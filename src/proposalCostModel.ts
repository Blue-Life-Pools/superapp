import { allocateProposalCosts } from './proposalPricing';

export type ProposalWaterBody = {
  id: string; name: string; type: string; include: boolean; category: string; gallons: number | null;
  monthlyPrice: number; frequency: string; disinfectionSystem: boolean; accessDifficulty: 'SIMPLE' | 'COMPLEX';
  priceManuallyAdjusted: boolean; priceMode: 'SUGGESTED' | 'CUSTOM';
};
export type ProposalOverheadSettings = { administrationPercent: number };
export type ProposalFuelSettings = { oneWayMiles: number | null; pricePerGallon: number | null; milesPerGallon: number | null; roundTrip: boolean };
export type CalculatorSettings = {
  targetMarginPercent: number; discountPercent: number; surchargePercent: number;
  chemicalsIncluded: boolean; chemicalProjection: number | null;
  suppliesOverride: number | null;
  fuel: ProposalFuelSettings;
} & ProposalOverheadSettings;
export type ProposalContext = {
  chemicalHistory: { averageMonthlyCost: number | null; months: number; from: string | null; to: string | null };
  latestFee: { month: string; monthlyFee: number } | null;
};
export type ProposalChemicalEstimate = {
  monthlyCost: number; basis: 'GALLONS' | 'SIZE'; propertyCount: number; recordedMonths: number;
};
export type ProposalChemicalSource = 'EXCLUDED' | 'MANUAL' | 'RECORDED_HISTORY' | 'COMPARABLE_PROPERTIES' | 'UNAVAILABLE';
export const poolBasePrices: Record<string, number> = { SMALL: 600, MEDIUM: 700, LARGE: 900, EXTRA_LARGE: 1300 };
const otherBasePrices: Record<string, number> = { SPA: 250, KIDDIE_POOL: 400, SPLASH_PAD: 400, DECORATIVE_WATER_FEATURE: 150 };
export const frequencyMultipliers: Record<string, number> = { '1x Weekly': .55, '2x Weekly': .8, '3x Weekly': 1, '5x Weekly': 1.35, '6x Weekly': 1.5, '7x Weekly': 1.65 };
export const chemicalRatesBySize: Record<string, number> = { SMALL: .17, MEDIUM: .22, LARGE: .24, EXTRA_LARGE: .24 };
export const calculatorRates = { chemicalDefault: .2, labor: .2, administration: .02 } as const;
export const defaultProposalOverhead: ProposalOverheadSettings = { administrationPercent: 2 };
export const defaultProposalFuel: ProposalFuelSettings = { oneWayMiles: null, pricePerGallon: 3.5, milesPerGallon: 20, roundTrip: false };
export const monthlyGasolineLimits = { minimum: 10, maximum: 30 } as const;
export const defaultSuppliesPerPool = 15;
const suppliesPoolTypes = new Set(['POOL', 'SWIMMING_POOL', 'KIDDIE_POOL']);
export const roundMoney = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;
const nonnegative = (n: number) => Number.isFinite(n) ? Math.max(0, n) : 0;
const percentageRate = (n: number) => Math.min(100, nonnegative(n)) / 100;

export function chemicalRateForSize(size: string | null | undefined) {
  return chemicalRatesBySize[size?.trim().toUpperCase() || ''] ?? calculatorRates.chemicalDefault;
}
export function categoryBasePrice(type: string, category: string) {
  return type === 'SWIMMING_POOL' ? poolBasePrices[category] ?? 700 : otherBasePrices[type] ?? 150;
}
export function commercialBasePrice(body: ProposalWaterBody) {
  const categoryBase = categoryBasePrice(body.type, body.category);
  const frequency = frequencyMultipliers[body.frequency] ?? 1;
  const access = body.accessDifficulty === 'COMPLEX' ? 1.05 : 1;
  const disinfection = body.disinfectionSystem ? 1 : 1.05;
  return { categoryBase, frequency, access, disinfection, price: Math.ceil(roundMoney(categoryBase * frequency * access * disinfection)) };
}

export function calculateProposal(bodies: ProposalWaterBody[], settings: CalculatorSettings) {
  const rates = { labor: calculatorRates.labor, administration: percentageRate(settings.administrationPercent) };
  const discount = Math.min(100, nonnegative(settings.discountPercent));
  const surcharge = nonnegative(settings.surchargePercent) / 100;
  const quotes = bodies.map(body => body.priceManuallyAdjusted ? Math.ceil(nonnegative(body.monthlyPrice)) : commercialBasePrice(body).price);
  const grossPrices = quotes.map(price => roundMoney(price * (1 + surcharge)));
  const included = bodies.flatMap((body, index) => body.include ? [{ description: body.name, type: body.type, frequency: body.frequency, baseMonthlyCost: grossPrices[index] }] : []);
  const subtotal = roundMoney(quotes.reduce((sum, price, index) => sum + (bodies[index].include ? price : 0), 0));
  const grossSubtotal = included.reduce((sum, body) => sum + body.baseMonthlyCost, 0);
  // Preserve the existing whole-dollar proposal/PDF allocation contract.
  const total = Math.max(0, Math.ceil(grossSubtotal * (1 - discount / 100) - 1e-8));
  const allocations = allocateProposalCosts(included, 0, discount, total);
  let allocationIndex = 0;
  const lines = bodies.map((body, index) => {
    const revenue = body.include ? allocations[allocationIndex++].monthlyCents / 100 : 0;
    const chemicalRate = settings.chemicalsIncluded ? chemicalRateForSize(body.category) : 0;
    return { body, base: commercialBasePrice(body), quotePrice: quotes[index], grossPrice: grossPrices[index], chemicalRate,
      costs: body.include ? { revenue, chemicalBudget: roundMoney(revenue * chemicalRate), laborRate: rates.labor, labor: roundMoney(revenue * rates.labor) } : null };
  });
  const sum = (key: keyof NonNullable<typeof lines[number]['costs']>) => roundMoney(lines.reduce((total, line) => total + (line.costs?.[key] ?? 0), 0));
  const chemicalBudget = sum('chemicalBudget');
  const chemicalCost = !settings.chemicalsIncluded ? 0 : settings.chemicalProjection === null ? null : roundMoney(nonnegative(settings.chemicalProjection));
  const defaultSupplies = defaultSuppliesPerPool * included.filter(body => suppliesPoolTypes.has(body.type)).length;
  const supplies = roundMoney(nonnegative(settings.suppliesOverride ?? defaultSupplies));
  const suppliesPercent = total > 0 ? supplies / total * 100 : null;
  const laborCost = roundMoney(total * rates.labor), administration = roundMoney(total * rates.administration);
  // Included water bodies on the same property share visits.
  const weeklyVisits = Math.max(0, ...included.map(body => Number.parseInt(body.frequency, 10) || 0));
  const { oneWayMiles, milesPerGallon, pricePerGallon, roundTrip } = settings.fuel;
  const monthlyMiles = oneWayMiles === null ? null : oneWayMiles * (roundTrip ? 2 : 1) * weeklyVisits * (52 / 12);
  const monthlyGallons = monthlyMiles === null || milesPerGallon === null || milesPerGallon <= 0 ? null : monthlyMiles / milesPerGallon;
  const calculatedGasoline = monthlyGallons === null || pricePerGallon === null ? null : roundMoney(monthlyGallons * pricePerGallon);
  const estimatedGasoline = calculatedGasoline === null || weeklyVisits === 0 ? calculatedGasoline
    : Math.min(monthlyGasolineLimits.maximum, Math.max(monthlyGasolineLimits.minimum, calculatedGasoline));
  const totalCost = chemicalCost === null || estimatedGasoline === null ? null : roundMoney(chemicalCost + laborCost + supplies + administration + estimatedGasoline);
  const profit = totalCost === null ? null : roundMoney(total - totalCost);
  const denominator = 1 - settings.targetMarginPercent / 100 - rates.labor - rates.administration;
  const priceReference = included.length && chemicalCost !== null && estimatedGasoline !== null && denominator > 0
    ? Math.ceil(((chemicalCost + supplies + estimatedGasoline) / denominator - 1e-8) / 10) * 10 : null;
  const chemicalPercent = total > 0 && chemicalCost !== null ? chemicalCost / total * 100 : null;
  return { lines, allocations, rates, subtotal, total, managementAdjustment: roundMoney(total - subtotal), chemicalCost, chemicalBudget, chemicalPercent, laborCost, supplies, suppliesPercent, administration, calculatedGasoline, estimatedGasoline, weeklyVisits, monthlyMiles, monthlyGallons, totalCost, profit, marginPercent: total > 0 && profit !== null ? profit / total * 100 : null, priceReference, targetSupportedByRates: denominator > 0, overconsumption: chemicalCost !== null && chemicalCost > chemicalBudget + .005 };
}
export type ProposalCalculation = ReturnType<typeof calculateProposal>;
