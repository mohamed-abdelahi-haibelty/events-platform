import { APP_NAME } from "@/lib/config";

export default function HomePage() {
  return (
    <main className="flex flex-1 flex-col items-center justify-center p-6">
      <h1 className="text-2xl font-semibold">{APP_NAME}</h1>
    </main>
  );
}
