// Harness-only stand-in for next/image: renders a plain <img>. Next-only props are dropped.
/* eslint-disable @next/next/no-img-element */
import type { ImgHTMLAttributes } from "react";
type Props = Omit<ImgHTMLAttributes<HTMLImageElement>, "src"> & { src: string | { src: string }; priority?: boolean; preload?: boolean; fill?: boolean; quality?: number; placeholder?: string };
const NEXT_ONLY = new Set(["priority", "preload", "fill", "quality", "placeholder"]);
export default function Image({ src, alt = "", ...props }: Props) {
  const rest = Object.fromEntries(Object.entries(props).filter(([key]) => !NEXT_ONLY.has(key)));
  return <img src={typeof src === "string" ? src : src.src} alt={alt} {...rest}/>;
}
