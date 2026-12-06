import type { Metadata } from "next";
import { SiteBackground } from "@/components/three/SiteBackground";
import { Nav } from "@/components/site/Nav";
import { Footer } from "@/components/site/Footer";
import { Hero } from "@/components/site/Hero";
import { Writing } from "@/components/site/Writing";
import {
  About,
  Experience,
  Skills,
  Patents,
  Education,
  Contact,
} from "@/components/site/Sections";

export const metadata: Metadata = {
  alternates: { canonical: "/", types: { "text/plain": "/llms.txt" } },
};

export default function Home() {
  return (
    <>
      <SiteBackground />
      <Nav />
      <main className="flex-1">
        <Hero />
        <About />
        <Experience />
        <Skills />
        <Patents />
        <Writing />
        <Education />
        <Contact />
      </main>
      <Footer />
    </>
  );
}
