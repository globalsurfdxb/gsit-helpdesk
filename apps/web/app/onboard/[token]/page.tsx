import { OnboardingForm } from '@/components/onboarding/public-form';

export default async function OnboardPage({ params }: PageProps<'/onboard/[token]'>) {
  const { token } = await params;
  return <OnboardingForm token={token} />;
}
