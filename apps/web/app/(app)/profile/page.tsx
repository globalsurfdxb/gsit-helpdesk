'use client';

import { PageHeader, TabPanel, Tabs } from '@helpdesk/ui';
import { PenLine, ShieldCheck, UserRound } from 'lucide-react';
import { useCallback, useSyncExternalStore } from 'react';
import { IdentityCard } from '@/components/profile/identity-card';
import { PrivilegesCard } from '@/components/profile/privileges-card';
import { ProfileForm } from '@/components/profile/profile-form';
import { SignaturesManager } from '@/components/profile/signatures-manager';
import { WorkloadCard } from '@/components/profile/workload-card';
import { useMe } from '@/lib/auth';

const TABS = ['details', 'signatures', 'privileges'] as const;
type Tab = (typeof TABS)[number];
const TAB_ID = 'profile';

// The tab lives in the URL hash (#signatures etc.), so links such as the reply box's "Manage" and the back button work
const subscribe = (onChange: () => void) => {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
};
const readHash = () => window.location.hash.slice(1);
const serverHash = () => '';

function useHashTab(): [Tab, (tab: Tab) => void] {
  const hash = useSyncExternalStore(subscribe, readHash, serverHash);
  const tab = (TABS as readonly string[]).includes(hash) ? (hash as Tab) : 'details';
  const setTab = useCallback((next: Tab) => {
    if (next === readHash()) return;
    // pushState rather than location.hash: no jump to an element with that id
    window.history.pushState(window.history.state, '', `#${next}`);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }, []);
  return [tab, setTab];
}

export default function ProfilePage() {
  const me = useMe();
  const [tab, setTab] = useHashTab();

  return (
    <>
      <PageHeader title="My profile" description="Your details, email signatures and what you can do in GSIT Helpdesk." />
      <div className="grid items-start gap-5 xl:grid-cols-[300px_minmax(0,1fr)] 2xl:grid-cols-[320px_minmax(0,1fr)]">
        <IdentityCard me={me} onShowPrivileges={() => setTab('privileges')} />
        <div className="min-w-0">
          <Tabs
            label="Profile sections"
            idBase={TAB_ID}
            value={tab}
            onChange={setTab}
            className="mb-4"
            items={[
              { key: 'details', label: 'Details', icon: <UserRound /> },
              { key: 'signatures', label: 'Email signatures', icon: <PenLine />, count: me.signatures.length },
              { key: 'privileges', label: 'Privileges', icon: <ShieldCheck />, count: me.permissions.length },
            ]}
          />
          {/* Panels stay mounted while hidden, so unsaved details or signature edits survive a tab switch */}
          <TabPanel idBase={TAB_ID} tabKey="details" className={tab === 'details' ? undefined : 'hidden'}>
            <div className="space-y-5">
              <ProfileForm key={me.id} me={me} />
              <WorkloadCard me={me} />
            </div>
          </TabPanel>
          <TabPanel idBase={TAB_ID} tabKey="signatures" className={tab === 'signatures' ? undefined : 'hidden'}>
            <SignaturesManager key={me.id} me={me} />
          </TabPanel>
          <TabPanel idBase={TAB_ID} tabKey="privileges" className={tab === 'privileges' ? undefined : 'hidden'}>
            <PrivilegesCard me={me} />
          </TabPanel>
        </div>
      </div>
    </>
  );
}
