import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "AcmeCloud AI Support | 100% Local RAG Agent",
  description:
    "Zero-API-key Customer Support RAG Knowledge Base Chatbot powered by ChromaDB, all-MiniLM-L6-v2, and local Ollama with Extractive Grounded Fallback.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased bg-slate-50 text-slate-900">
        {children}
      </body>
    </html>
  );
}
