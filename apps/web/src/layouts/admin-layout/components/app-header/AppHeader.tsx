import { ThemeToggle } from "../theme-toggle/ThemeToggle";

type AppHeaderProps = {
  dark: boolean;
  onToggleTheme: () => void;
};

export function AppHeader({ dark, onToggleTheme }: AppHeaderProps) {
  return (
    <div className="flex w-full items-center justify-between gap-4 px-5 py-3">
      <span className="font-semibold">智慧体育云平台</span>
      <ThemeToggle dark={dark} onToggle={onToggleTheme} />
    </div>
  );
}
