import { SeoArticle, seoMetadata } from "@/components/marketing/seo-page";
import { seoPage } from "@/lib/seo-pages";

const page = seoPage("/money-management-app");
export const metadata = seoMetadata(page);

export default function Page() {
  return <SeoArticle page={page} />;
}
