/** Keyboard shortcuts of the command centre. A plain module so server pages (Help) can list them too. */
export const SHORTCUTS: { keys: string[]; text: string }[] = [
  { keys: ["Ctrl", "K"], text: "Open the command centre (⌘K on a Mac)" },
  { keys: ["/"], text: "Open the command centre to search" },
  { keys: ["N"], text: "Create something new (the first create command)" },
  { keys: ["?"], text: "Show these keyboard shortcuts" },
  { keys: ["↑", "↓"], text: "Move through the results" },
  { keys: ["Enter"], text: "Open the chosen result" },
  { keys: ["Esc"], text: "Close" },
];
