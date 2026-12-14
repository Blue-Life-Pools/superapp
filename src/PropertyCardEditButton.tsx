import { WorkspaceIcon } from './WorkspaceIcon';

export function PropertyCardEditButton({ label, onClick, disabled = false }: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
}) {
  return <button type="button" className="property-card-edit-button" aria-label={label} title={label} disabled={disabled} onClick={onClick}>
    <WorkspaceIcon name="edit" />
  </button>;
}
