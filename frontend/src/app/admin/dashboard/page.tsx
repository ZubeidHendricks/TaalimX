'use client'

import { useEffect, useRef, useState } from 'react'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Activity, BookOpen, CreditCard, GraduationCap, LayoutDashboard, Landmark, Settings, Users } from 'lucide-react'
import { withAdminAuth } from '@/middleware/withAuth'
import OverviewTab from '@/components/admin/OverviewTab'
import ActivityTab from '@/components/admin/ActivityTab'
import PeopleTab from '@/components/admin/PeopleTab'
import TeachersTab from '@/components/admin/TeachersTab'
import ClassesTab from '@/components/admin/ClassesTab'
import PaymentsTab from '@/components/admin/PaymentsTab'
import PayoutsTab from '@/components/admin/PayoutsTab'
import SettingsTab from '@/components/admin/SettingsTab'

const TABS = [
  { value: 'overview', label: 'Overview', icon: LayoutDashboard },
  { value: 'activity', label: 'Activity', icon: Activity },
  { value: 'people', label: 'People', icon: Users },
  { value: 'teachers', label: 'Teachers', icon: GraduationCap },
  { value: 'classes', label: 'Classes', icon: BookOpen },
  { value: 'payments', label: 'Payments', icon: CreditCard },
  { value: 'payouts', label: 'Payouts', icon: Landmark },
  { value: 'settings', label: 'Settings', icon: Settings }
]

function AdminDashboard() {
  const [tab, setTab] = useState('overview')
  const bar = useRef<HTMLDivElement>(null)

  // On phones the tab strip scrolls sideways: keep the chosen tab in view and go back to the top of the page
  useEffect(() => {
    const active = bar.current?.querySelector<HTMLElement>('[data-state="active"]')
    active?.scrollIntoView({ block: 'nearest', inline: 'center', behavior: 'smooth' })
  }, [tab])

  const choose = (value: string) => {
    setTab(value)
    if (window.scrollY > 200) window.scrollTo({ top: 0, behavior: 'smooth' })
  }

  return (
    <div className="min-h-screen">
      <div className="page">
        <div className="mb-6 md:mb-8">
          <p className="eyebrow">Admin</p>
          <h1 className="page-title mt-2">Marketplace</h1>
          <p className="page-subtitle">See what’s happening on TaalimX, vet teachers, follow every class from booking to payout, and run the marketplace.</p>
        </div>

        <Tabs value={tab} onValueChange={choose}>
          <div
            ref={bar}
            className="sticky top-16 z-30 -mx-5 mb-6 overflow-x-auto bg-background/90 px-5 py-2 backdrop-blur-md [scrollbar-width:none] md:static md:mx-0 md:bg-transparent md:px-0 md:py-0 md:backdrop-blur-none [&::-webkit-scrollbar]:hidden"
          >
            <TabsList>
              {TABS.map(t => (
                <TabsTrigger key={t.value} value={t.value} className="gap-2">
                  <t.icon className="h-4 w-4" />
                  {t.label}
                </TabsTrigger>
              ))}
            </TabsList>
          </div>

          {/* Each tab mounts only while active so it fetches fresh data when opened */}
          <TabsContent value="overview">{tab === 'overview' && <OverviewTab onNavigate={choose} />}</TabsContent>
          <TabsContent value="activity">{tab === 'activity' && <ActivityTab />}</TabsContent>
          <TabsContent value="people">{tab === 'people' && <PeopleTab />}</TabsContent>
          <TabsContent value="teachers">{tab === 'teachers' && <TeachersTab />}</TabsContent>
          <TabsContent value="classes">{tab === 'classes' && <ClassesTab />}</TabsContent>
          <TabsContent value="payments">{tab === 'payments' && <PaymentsTab />}</TabsContent>
          <TabsContent value="payouts">{tab === 'payouts' && <PayoutsTab />}</TabsContent>
          <TabsContent value="settings">{tab === 'settings' && <SettingsTab />}</TabsContent>
        </Tabs>
      </div>
    </div>
  )
}

export default withAdminAuth(AdminDashboard)
