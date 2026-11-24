import { PrivateDocument } from "@/components/shell/private-document";

export { generatePrivateViewport as generateViewport } from "@/lib/private-viewport";
export const instant = false;

export default function WelcomeLayout({ children }: LayoutProps<"/[locale]/welcome">) {
  return (
    <>
      <PrivateDocument />
      {children}
    </>
  );
}
