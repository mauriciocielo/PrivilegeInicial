"use client";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";
import { rotaSite } from "../lib/site/rotas";
const Internal = dynamic(() => import("./InternalProviders"));
export default function Providers(props: {
  googleClientId: string;
  children: React.ReactNode;
}) {
  const path = usePathname();
  return rotaSite(path || "") ? props.children : <Internal {...props} />;
}
