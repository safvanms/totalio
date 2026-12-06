import { SeoArticle, seoMetadata } from "@/components/marketing/seo-page";
import { seoPage } from "@/lib/seo-pages";

const page = seoPage("/expense-tracker");
export const metadata = seoMetadata(page);

export default function Page() {
  return <SeoArticle page={page} />;
}
