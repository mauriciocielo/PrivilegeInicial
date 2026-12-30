"use client";
import "./internal-fonts.css";
import { Toaster } from "sonner";
import TransitionProvider from "../components/TransitionProvider";
import ConfirmProvider from "../components/ConfirmProvider";
import PwaAutoUpdate from "../components/PwaAutoUpdate";
import { GoogleOAuthProvider } from "@react-oauth/google";

export default function InternalProviders({
  googleClientId,
  children,
}: {
  googleClientId: string;
  children: React.ReactNode;
}) {
  return (
    <GoogleOAuthProvider clientId={googleClientId}>
      <PwaAutoUpdate />
      <Toaster position="top-right" richColors />
      <ConfirmProvider />
      <TransitionProvider>{children}</TransitionProvider>
    </GoogleOAuthProvider>
  );
}
