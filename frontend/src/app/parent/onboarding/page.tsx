'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { Check, ChevronLeft, ArrowRight, CreditCard, Loader2, Plus } from 'lucide-react'
import AddCardDialog, { waitForSavedCard } from '@/components/AddCardDialog'
import { api, apiError, cardLabel, SavedCard } from '@/lib/api'
import { withParentAuth } from '@/middleware/withAuth'
import { SuccessCelebration } from '@/components/motion/SuccessCelebration'
import { Avatar } from '../_ui'

interface Student {
  id: number
  first_name: string
  last_name: string
  arabic_recitation_level: string
}

const LEVELS = [
  { value: 'beginner', label: 'Beginner — learning the letters' },
  { value: 'intermediate', label: 'Intermediate — reads with some help' },
  { value: 'advanced', label: 'Advanced — reads fluently' },
  { value: 'expert', label: 'Fluent — tajweed or memorisation' }
]

const STEPS = ['Your details', 'Your children', 'Save a card', 'All set']

const emptyChild = {
  firstName: '',
  lastName: '',
  dateOfBirth: '',
  schoolName: '',
  grade: '',
  arabicRecitationLevel: 'beginner'
}

function ParentOnboarding() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  const [step, setStep] = useState(0)
  const [cards, setCards] = useState<SavedCard[]>([])
  const [addCardOpen, setAddCardOpen] = useState(false)
  const [confirmingCard, setConfirmingCard] = useState(false)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [profile, setProfile] = useState({ firstName: '', lastName: '', phoneNumber: '', address: '' })
  const [students, setStudents] = useState<Student[]>([])
  const [child, setChild] = useState(emptyChild)

  useEffect(() => {
    const load = async () => {
      try {
        const [status, parent, kids, savedCards] = await Promise.all([
          api.get('/api/parents/onboarding'),
          api.get('/api/parents/profile'),
          api.get<Student[]>('/api/students'),
          api.get<SavedCard[]>('/api/payment-methods').catch(() => [] as SavedCard[])
        ])
        if (status.completed) {
          router.replace('/parent/dashboard')
          return
        }
        setProfile({
          firstName: parent.first_name || '',
          lastName: parent.last_name || '',
          phoneNumber: parent.phone_number || '',
          address: parent.address || ''
        })
        setStudents(kids)
        setCards(savedCards)
        // Returning from the card provider resumes on the card step
        const returnedFromProvider = searchParams.get('saved') || searchParams.get('cancelled')
        if (returnedFromProvider && kids.length > 0) {
          setStep(2)
          router.replace('/parent/onboarding')
          if (searchParams.get('cancelled')) {
            toast({ title: 'No card saved', description: 'You can add one now, or skip and pay before each lesson.' })
          } else {
            setConfirmingCard(true)
            waitForSavedCard().then(async (saved) => {
              setCards(await api.get<SavedCard[]>('/api/payment-methods').catch(() => [] as SavedCard[]))
              setConfirmingCard(false)
              if (saved) setStep(3)
              else toast({ title: 'Still confirming your card', description: 'It can take a minute. You can continue and check later under Payments.' })
            })
          }
        } else if (status.steps?.profile) {
          setStep(kids.length > 0 ? (savedCards.length > 0 ? 3 : 2) : 1)
        }
      } catch (error) {
        toast({ title: 'Error', description: apiError(error, 'Could not load your account'), variant: 'destructive' })
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [router, toast, searchParams])

  const saveProfile = async () => {
    if (!profile.firstName || !profile.lastName || !profile.phoneNumber) {
      toast({ title: 'Missing details', description: 'Name and phone number are required', variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      await api.put('/api/parents/profile', profile)
      setStep(1)
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to save your details'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const addChild = async () => {
    if (!child.firstName || !child.lastName || !child.dateOfBirth) {
      toast({ title: 'Missing details', description: "Your child's name and date of birth are required", variant: 'destructive' })
      return
    }
    setSaving(true)
    try {
      const created = await api.post<Student>('/api/students', child)
      setStudents(prev => [created, ...prev])
      setChild(emptyChild)
      toast({ title: 'Child added', description: `${created.first_name} has been added.` })
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Failed to add child'), variant: 'destructive' })
    } finally {
      setSaving(false)
    }
  }

  const finish = async () => {
    setSaving(true)
    try {
      await api.post('/api/parents/onboarding/complete')
      router.push('/parent/teachers')
    } catch (error) {
      toast({ title: 'Error', description: apiError(error, 'Could not finish onboarding'), variant: 'destructive' })
      setSaving(false)
    }
  }

  if (loading) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center">
        <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
      </div>
    )
  }

  const HEADINGS = [
    { title: 'Tell us about you', subtitle: 'Teachers use these details to reach you about your children’s lessons.' },
    { title: 'Who will be learning?', subtitle: 'Add each child you’d like to enrol. You can add more later.' },
    { title: 'Save a card', subtitle: 'Your card is charged automatically after each lesson is completed, so there’s nothing to pay when you book. Optional.' },
    { title: '', subtitle: '' },
  ]

  return (
    <div className="container max-w-xl py-10 md:py-16">
      {/* Progress */}
      <div className="mb-10">
        <div className="flex items-center justify-between text-sm">
          <span className="font-medium">Step <span className="num">{step + 1}</span> of <span className="num">{STEPS.length}</span></span>
          <span className="text-muted-foreground">{STEPS[step]}</span>
        </div>
        <div className="mt-3 grid grid-cols-4 gap-1.5" aria-hidden>
          {STEPS.map((label, i) => (
            <span key={label} className={`h-1.5 rounded-full transition-colors duration-500 ${i <= step ? 'bg-primary' : 'bg-border'}`} />
          ))}
        </div>
      </div>

      {step < 3 && (
        <div className="mb-8">
          <h1 className="page-title">{HEADINGS[step].title}</h1>
          <p className="page-subtitle">{HEADINGS[step].subtitle}</p>
        </div>
      )}

      {step === 0 && (
        <div className="space-y-5">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="firstName">First name</Label>
              <Input id="firstName" autoComplete="given-name" value={profile.firstName} onChange={e => setProfile({ ...profile, firstName: e.target.value })} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="lastName">Last name</Label>
              <Input id="lastName" autoComplete="family-name" value={profile.lastName} onChange={e => setProfile({ ...profile, lastName: e.target.value })} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="phone">Phone number</Label>
            <Input id="phone" type="tel" autoComplete="tel" value={profile.phoneNumber} onChange={e => setProfile({ ...profile, phoneNumber: e.target.value })} />
          </div>
          <div className="space-y-2">
            <Label htmlFor="address">Address <span className="font-normal text-muted-foreground">(optional, for lessons at home)</span></Label>
            <Input id="address" autoComplete="street-address" value={profile.address} onChange={e => setProfile({ ...profile, address: e.target.value })} />
          </div>
          <div className="flex justify-end pt-4">
            <Button size="lg" onClick={saveProfile} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Continue <ArrowRight />
            </Button>
          </div>
        </div>
      )}

      {step === 1 && (
        <div className="space-y-6">
          {students.length > 0 && (
            <ul className="divide-y rounded-2xl border bg-card shadow-card">
              {students.map(s => (
                <li key={s.id} className="flex items-center gap-3 px-4 py-3">
                  <Avatar name={`${s.first_name} ${s.last_name}`} tone="green" size="sm" />
                  <span className="flex-1 font-medium">{s.first_name} {s.last_name}</span>
                  <span className="text-sm capitalize text-muted-foreground">{s.arabic_recitation_level}</span>
                  <Check className="h-4 w-4 text-success" />
                </li>
              ))}
            </ul>
          )}

          <div className="space-y-4 rounded-2xl border bg-card p-5 shadow-card">
            <p className="text-sm font-medium">{students.length > 0 ? 'Add another child' : 'Add a child'}</p>
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <Label htmlFor="childFirst">First name</Label>
                <Input id="childFirst" value={child.firstName} onChange={e => setChild({ ...child, firstName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="childLast">Last name</Label>
                <Input id="childLast" value={child.lastName} onChange={e => setChild({ ...child, lastName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="dob">Date of birth</Label>
                <Input id="dob" type="date" value={child.dateOfBirth} max={new Date().toISOString().slice(0, 10)}
                  onChange={e => setChild({ ...child, dateOfBirth: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label>Qur&apos;an reading level</Label>
                <Select value={child.arabicRecitationLevel} onValueChange={v => setChild({ ...child, arabicRecitationLevel: v })}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    {LEVELS.map(l => <SelectItem key={l.value} value={l.value}>{l.label}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-2">
                <Label htmlFor="school">School <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input id="school" value={child.schoolName} onChange={e => setChild({ ...child, schoolName: e.target.value })} />
              </div>
              <div className="space-y-2">
                <Label htmlFor="grade">Grade <span className="font-normal text-muted-foreground">(optional)</span></Label>
                <Input id="grade" value={child.grade} onChange={e => setChild({ ...child, grade: e.target.value })} />
              </div>
            </div>
            <Button variant="outline" onClick={addChild} disabled={saving}>
              {saving ? <Loader2 className="animate-spin" /> : <Plus />}
              Add child
            </Button>
          </div>

          <div className="flex items-center justify-between pt-2">
            <Button variant="ghost" onClick={() => setStep(0)}>
              <ChevronLeft /> Back
            </Button>
            <Button size="lg" onClick={() => setStep(2)} disabled={students.length === 0}>
              Continue <ArrowRight />
            </Button>
          </div>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-6">
          {confirmingCard && (
            <div className="flex items-center gap-2.5 rounded-xl bg-info-soft px-4 py-3 text-sm text-info">
              <Loader2 className="h-4 w-4 animate-spin" />
              Confirming your card with the payment provider…
            </div>
          )}
          {cards.length > 0 ? (
            <ul className="divide-y rounded-2xl border bg-card shadow-card">
              {cards.map(card => (
                <li key={card.id} className="flex items-center gap-3 px-4 py-3.5">
                  <CreditCard className="h-5 w-5 text-muted-foreground" />
                  <span className="num flex-1 font-medium">{cardLabel(card)}</span>
                  {card.isDefault && <span className="text-xs font-medium text-muted-foreground">Default</span>}
                  <Check className="h-4 w-4 text-success" />
                </li>
              ))}
            </ul>
          ) : (
            <ul className="space-y-3 rounded-2xl border bg-card p-5 text-[15px] shadow-card">
              {[
                'Nothing is charged now, only after a lesson has happened.',
                'Your card is stored by PayFast or Stripe, never by TaalimX.',
                'Remove it any time under Payments.',
              ].map(t => (
                <li key={t} className="flex items-start gap-3">
                  <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
                  <span>{t}</span>
                </li>
              ))}
            </ul>
          )}
          <div className="flex flex-col-reverse gap-3 pt-2 sm:flex-row sm:items-center sm:justify-between">
            <Button variant="ghost" onClick={() => setStep(1)} className="self-start">
              <ChevronLeft /> Back
            </Button>
            <div className="flex flex-col gap-2 sm:flex-row">
              {cards.length === 0 && (
                <Button variant="ghost" onClick={() => setStep(3)} disabled={confirmingCard}>
                  Skip, I&apos;ll pay per lesson
                </Button>
              )}
              {cards.length === 0 ? (
                <Button size="lg" onClick={() => setAddCardOpen(true)} disabled={confirmingCard}>
                  <CreditCard /> Save a card
                </Button>
              ) : (
                <Button size="lg" onClick={() => setStep(3)}>
                  Continue <ArrowRight />
                </Button>
              )}
            </div>
          </div>
          <AddCardDialog open={addCardOpen} onOpenChange={setAddCardOpen} returnPath="/parent/onboarding" />
        </div>
      )}

      {step === 3 && (
        <div className="rounded-2xl border bg-card px-6 py-12 shadow-card">
          <SuccessCelebration title="You’re all set" confetti={false}>
            {students.length} {students.length === 1 ? 'child' : 'children'} added. Next, choose a teacher and book a lesson.
          </SuccessCelebration>
          <ul className="mx-auto mt-8 max-w-sm space-y-2.5 text-sm text-muted-foreground">
            {[
              'Every teacher is ID-checked and interviewed by our team.',
              cards.length > 0
                ? 'Your card is charged automatically after each completed lesson.'
                : 'You pay when you book. TaalimX holds the payment until the lesson has taken place.',
              'Cancel a paid lesson and you’ll be refunded.',
            ].map(t => (
              <li key={t} className="flex items-start gap-2.5">
                <Check className="mt-0.5 h-4 w-4 shrink-0 text-success" strokeWidth={2.5} />
                <span>{t}</span>
              </li>
            ))}
          </ul>
          <div className="mt-10 flex items-center justify-between">
            <Button variant="ghost" onClick={() => setStep(2)}>
              <ChevronLeft /> Back
            </Button>
            <Button size="lg" onClick={finish} disabled={saving}>
              {saving && <Loader2 className="animate-spin" />}
              Find a teacher <ArrowRight />
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}

export default withParentAuth(ParentOnboarding)
