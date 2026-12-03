import { Dropdown } from '@/components/common/Dropdown';
import type { ActiveAssistantOption } from '@/features/coordinator/types';

export function AssistantDropdown({ label, placeholder, assistants, selectedValue, onValueChange, enabled }: {
  label: string;
  placeholder: string;
  assistants: readonly ActiveAssistantOption[];
  selectedValue: string;
  onValueChange: (value: string) => void;
  enabled?: boolean;
}) {
  return (
    <Dropdown
      label={label}
      selectedValue={selectedValue}
      onValueChange={onValueChange}
      enabled={enabled}
      searchPlaceholder="Cari Asprak berdasarkan nama atau NIM"
    >
      <Dropdown.Item label={placeholder} value="" />
      {assistants.map((assistant) => (
        <Dropdown.Item
          key={assistant.id}
          value={assistant.id}
          label={`${assistant.name} (${assistant.email})${assistant.studentNumber ? ` · NIM ${assistant.studentNumber}` : ''}`}
          searchFields={[assistant.name, assistant.studentNumber]}
        />
      ))}
    </Dropdown>
  );
}
