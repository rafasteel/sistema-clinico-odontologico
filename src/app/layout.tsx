import type { Metadata } from "next";
import "./globals.css";
import AccesoSistema from "@/components/AccesoSistema";

export const metadata: Metadata = {
    title: "Sistema Clínico Odontológico",
    description: "Sistema clínico administrativo odontológico",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="es">
            <body><AccesoSistema>{children}</AccesoSistema></body>
        </html>
    );
}
