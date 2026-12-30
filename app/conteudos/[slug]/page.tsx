import { renderSite, meta } from "../../../components/site/Site";
export const dynamic = "force-dynamic";
export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return meta("conteudos/" + (await params).slug);
}
export default async function Page({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  return renderSite("conteudos/" + (await params).slug);
}
