import {renderSite,meta} from '../../components/site/Site'
export const dynamic='force-dynamic'
export async function generateMetadata({params}:{params:Promise<{slug:string}>}){return meta((await params).slug)}
export default async function Page({params}:{params:Promise<{slug:string}>}){return renderSite((await params).slug)}
