import { UpdateForm } from '@/components/onboarding/update-form';

export default async function UpdatePage({ params }: PageProps<'/update/[token]'>) {
  const { token } = await params;
  return <UpdateForm token={token} />;
}
