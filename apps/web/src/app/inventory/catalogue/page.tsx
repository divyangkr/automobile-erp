import type { Metadata } from 'next';
import { CatalogueList } from '@/components/inventory/CatalogueList';

export const metadata: Metadata = { title: 'Catalogue' };

export default function CataloguePage() {
  return <CatalogueList />;
}
