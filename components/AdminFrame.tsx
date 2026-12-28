import { AppNav } from "./AppNav";

type AdminFrameProps = {
  title: string;
  children: React.ReactNode;
};

export function AdminFrame({ title, children }: AdminFrameProps) {
  return (
    <div className="page">
      <header className="topbar">
        <p className="brand">FinanceFlow</p>
        <h1>{title}</h1>
      </header>
      <AppNav />
      {children}
    </div>
  );
}
