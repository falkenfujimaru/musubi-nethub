import { NetBirdLogo } from "./NetBirdLogo";

export function PoweredByNetBird() {
  return (
    <a
      href="https://musubi.futago.dev"
      target="_blank"
      rel="noopener noreferrer"
      className="flex items-center justify-center mt-8 gap-2 group cursor-pointer"
    >
      <span className="font-mono text-xs uppercase tracking-widest text-nb-gray-400 text-center group-hover:opacity-80 transition-all">
        Powered by
      </span>
      <NetBirdLogo size="small" mobile={false} />
    </a>
  );
}
