import { after } from "next/server";
import { Landing } from "@p10/core/ui/shell.tsx";
import { auth } from "@/lib/auth.ts";
import { brand, help } from "@/lib/brand.ts";
import { demoAction } from "./actions.ts";

export default async function Home() {
  const session = await auth.getSession().catch(() => null);
  // Get a ready-made demo waiting while the visitor reads, so "Try the live demo" opens at once.
  if (!session) after(() => auth.warmDemo().catch(() => {}));
  return (
    <Landing
      brand={brand}
      headline="Never run out"
      highlight="of what sells."
      sub="Products, stock levels, low-stock alerts and purchase and sales orders in one calm screen. No more spreadsheets."
      shot="/shot-light.png"
      signedIn={!!session}
      demo={demoAction}
      forWho={["Small shops", "Warehouses", "Online sellers"]}
      steps={["Add products and suppliers", "Receive and sell", "Stock updates itself", "Reorder before you run out"]}
      trust={["Every stock change is kept in a history."]}
      faq={help.faq}
      features={[
        { icon: "tag", title: "Products and stock", text: "SKUs, categories, costs and prices, with live on-hand, incoming and available numbers." },
        { icon: "bolt", title: "Low-stock alerts", text: "See what needs reordering and draft purchase orders per supplier in one click." },
        { icon: "file", title: "Purchase orders", text: "Draft, send, receive. Receiving adds the stock automatically." },
        { icon: "check", title: "Sales orders", text: "Shipping checks stock first, so you never sell what you do not have." },
        { icon: "clock", title: "Full history", text: "Every change is a recorded movement, so the history always matches the total." },
        { icon: "download", title: "CSV export", text: "Open your stock list in Excel or Google Sheets any time." },
      ]}
      photos={["/photo-1.webp", "/photo-2.webp"]}
      tour={[
        { src: "/tour-1.jpg", title: "Every product, live", text: "On hand, incoming and available." },
        { src: "/tour-2.jpg", title: "See demand coming", text: "Weekly sales for each product." },
        { src: "/tour-3.jpg", title: "Orders in one list", text: "Every order and its status." },
      ]}
      phoneShot="/shot-phone.jpg"
      stack={["Next.js 16", "React 19", "TypeScript", "PostgreSQL", "Stock ledger", "Window functions", "Vercel"]}
    />
  );
}
