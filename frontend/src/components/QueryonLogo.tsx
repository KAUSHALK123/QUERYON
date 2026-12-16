export function QueryonLogo({ className = 'w-9 h-9' }: { className?: string }) {
  return (
    <img
      src="/queryon-logo.svg"
      alt="Queryon logo"
      className={`${className} select-none shrink-0`}
      draggable={false}
    />
  );
}
