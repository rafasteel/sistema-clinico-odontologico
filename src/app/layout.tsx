import type { Metadata, Viewport } from "next";
import "./globals.css";
import AccesoSistema from "@/components/AccesoSistema";

export const metadata: Metadata = {
    title: "Sistema Clínico Odontológico",
    description: "Gestión clínica, agenda, expediente digital y finanzas para clínicas odontológicas",
};

export const viewport: Viewport = {
    width: "device-width",
    initialScale: 1,
    themeColor: "#0f766e",
};

export default function RootLayout({
    children,
}: Readonly<{
    children: React.ReactNode;
}>) {
    return (
        <html lang="es">
            <body className="antialiased">
                <AccesoSistema>{children}</AccesoSistema>
            </body>
        </html>
    );
}
