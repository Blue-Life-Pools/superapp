import type { ReactNode } from 'react';

export function PropertyEditTarget({ label, onEdit, children }: {
  label: string;
  onEdit?: () => void;
  children: ReactNode;
}) {
  if (!onEdit) return <>{children}</>;
  return <button
    type="button"
    className="property-edit-target"
    aria-label={`Edit ${label}`}
    title={`Double-click to edit ${label}`}
    onDoubleClick={onEdit}
    onClick={event => {
      if (event.detail === 0 || (event.nativeEvent as PointerEvent).pointerType === 'touch') onEdit();
    }}
  >{children}</button>;
}
