import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import AccesoSistema from "@/components/AccesoSistema";

const plusJakarta = Plus_Jakarta_Sans({
    subsets: ["latin"],
    weight: ["400", "500", "600", "700", "800"],
    variable: "--font-sans",
    display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
    subsets: ["latin"],
    weight: ["500", "600", "700"],
    variable: "--font-mono",
    display: "swap",
});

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
        <html lang="es" className={`${plusJakarta.variable} ${jetbrainsMono.variable}`}>
            <body className="antialiased">
                <AccesoSistema>{children}</AccesoSistema>
            </body>
        </html>
    );
}
