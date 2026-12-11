import { Atom, AudioWaveform, BookOpen, Braces, Briefcase, Cpu, Database, Dices, Layers, MemoryStick, Network, Sigma, Terminal, Zap, type LucideIcon } from "lucide-react";

/** Every subject gets its own cloth colour for the book cover, plus an accent for the paper and the laptop. */
export interface Accent {
  /** Cover cloth, light and dark end of the gradient. */
  cover: [string, string];
  /** Bright accent (laptop, night paper). */
  accent: string;
  /** Darker accent that reads well on the cream paper. */
  ink: string;
  icon: LucideIcon;
}

const ACCENTS: Record<string, Accent> = {
  fizika: { cover: ["#8a4b0f", "#3d2006"], accent: "#f59e0b", ink: "#a85d07", icon: Atom },
  villanytan: { cover: ["#7a6208", "#352a04"], accent: "#eab308", ink: "#8a6a00", icon: Zap },
  jelek: { cover: ["#0f5b6e", "#062831"], accent: "#22d3ee", ink: "#0e7490", icon: AudioWaveform },
  valszeg: { cover: ["#0b6650", "#032a20"], accent: "#34d399", ink: "#047857", icon: Dices },
  mikroproc: { cover: ["#8c3512", "#3b1405"], accent: "#fb923c", ink: "#c2410c", icon: Cpu },
  szarch: { cover: ["#8b1e1e", "#3a0b0b"], accent: "#f87171", ink: "#b91c1c", icon: MemoryStick },
  algoritmusok: { cover: ["#1f3f97", "#0c1a42"], accent: "#60a5fa", ink: "#1d4ed8", icon: Network },
  adatbazisok: { cover: ["#145a55", "#062523"], accent: "#2dd4bf", ink: "#0f766e", icon: Database },
  prog2: { cover: ["#5b21b6", "#25094d"], accent: "#a78bfa", ink: "#6d28d9", icon: Braces },
  progparadigma: { cover: ["#9d174d", "#41071f"], accent: "#f472b6", ink: "#be185d", icon: Layers },
  opszisz: { cover: ["#5b1f86", "#240a38"], accent: "#c084fc", ink: "#7e22ce", icon: Terminal },
  analizis: { cover: ["#3730a3", "#14113f"], accent: "#818cf8", ink: "#4338ca", icon: Sigma },
  menedzsment: { cover: ["#3f4a2a", "#181d0f"], accent: "#a3e635", ink: "#4d7c0f", icon: Briefcase },
};

const DEFAULT: Accent = { cover: ["#3f3f56", "#17171f"], accent: "#a5b4fc", ink: "#4338ca", icon: BookOpen };

export const accentFor = (slug: string): Accent => ACCENTS[slug] ?? DEFAULT;
