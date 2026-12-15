import type { DiagramMetadata } from '../types.ts';

export default {
  id: 'memorymap',
  name: 'Memory Map',
  description: 'Document memory regions, nested sections and notes',
  examples: [
    {
      title: 'Boot Memory',
      isDefault: true,
      code: `memorymap-beta vertical
group "0x00000000"
  section "Bootloader"
    style "fill:#F4CCCC"
    note "Reserved for boot firmware."
group "0x00080000"
  section "Application"
    section "Code"
    section "Data"`,
    },
  ],
} satisfies DiagramMetadata;
