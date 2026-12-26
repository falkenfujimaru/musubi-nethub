import { cn } from "@/utils/helpers";
import musubiFullDark from "@/assets/musubi-full.svg";
import musubiFullLight from "@/assets/musubi-full-light.svg";
import musubiMark from "@/assets/musubi.svg";

type Props = {
  size?: "small" | "default" | "large";
  mobile?: boolean;
};

const sizes = {
  small: {
    desktop: 18,
    mobile: 20,
  },
  default: {
    desktop: 22,
    mobile: 30,
  },
  large: {
    desktop: 26,
    mobile: 40,
  },
};

export const NetBirdLogo = ({ size = "default", mobile = true }: Props) => {
  return (
    <>
      <img
        src={musubiFullLight}
        height={sizes[size].desktop}
        style={{ height: sizes[size].desktop }}
        alt="Musubi Logo"
        className={cn(mobile && "hidden md:block", "block dark:hidden group-hover:opacity-80 transition-all")}
      />
      <img
        src={musubiFullDark}
        height={sizes[size].desktop}
        style={{ height: sizes[size].desktop }}
        alt="Musubi Logo"
        className={cn(mobile && "hidden md:block", "hidden dark:block group-hover:opacity-80 transition-all")}
      />
      {mobile && (
        <img
          src={musubiMark}
          width={sizes[size].mobile}
          style={{ width: sizes[size].mobile }}
          alt="Musubi Logo"
          className={cn(mobile && "md:hidden ml-4")}
        />
      )}
    </>
  );
};
