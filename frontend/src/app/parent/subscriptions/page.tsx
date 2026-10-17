'use client'

import { useEffect, useState } from 'react'
import { useRouter, useSearchParams } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { CreditCard } from 'lucide-react'
import axios from 'axios'
import { formatMoney } from '@/lib/money'

// Legacy PayPal plans are created in rand by the API (routes/subscriptions.js)
const PLAN_CURRENCY = 'ZAR'
const formatPlan = (value: number | string | null | undefined) => formatMoney(value, PLAN_CURRENCY)
import { EmptyState, PageHeader, PageLoading } from '../_ui'

interface Student {
  id: number
  first_name: string
  last_name: string
  arabic_recitation_level: string
}

interface SubscriptionPlan {
  id: number
  name: string
  description: string
  price_per_lesson: number
  frequency: string
  teacher_first_name: string
  teacher_last_name: string
  teacher_id: number
}

interface Subscription {
  id: number
  plan_name: string
  plan_description: string
  price_per_lesson: number
  frequency: string
  status: string
  student_first_name: string
  student_last_name: string
  teacher_first_name: string
  teacher_last_name: string
  start_date: string
  activated_at?: string
  cancelled_at?: string
  paypal_subscription_id: string
}

export default function ParentSubscriptions() {
  const router = useRouter()
  const searchParams = useSearchParams()
  const { toast } = useToast()
  
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [students, setStudents] = useState<Student[]>([])
  const [availablePlans, setAvailablePlans] = useState<SubscriptionPlan[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [showSubscribeDialog, setShowSubscribeDialog] = useState(false)
  const [selectedPlan, setSelectedPlan] = useState<SubscriptionPlan | null>(null)
  const [selectedStudent, setSelectedStudent] = useState<string>('')
  const [isCreatingSubscription, setIsCreatingSubscription] = useState(false)

  useEffect(() => {
    fetchData()
    
    // Handle PayPal return
    const status = searchParams.get('status')
    const subscriptionId = searchParams.get('subscription_id')
    
    if (status === 'success' && subscriptionId) {
      handlePayPalReturn(subscriptionId)
    } else if (status === 'cancelled') {
      toast({
        title: 'Subscription Cancelled',
        description: 'You cancelled the subscription setup. No charges were made.',
        variant: 'destructive'
      })
    }
  }, [searchParams])

  const fetchData = async () => {
    try {
      setIsLoading(true)
      const token = localStorage.getItem('token')
      
      if (!token) {
        router.push('/sign-in')
        return
      }

      const config = {
        headers: { Authorization: `Bearer ${token}` }
      }

      const [subscriptionsResponse, studentsResponse] = await Promise.all([
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions`, config),
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/students`, config)
      ])

      setSubscriptions(subscriptionsResponse.data)
      setStudents(studentsResponse.data)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to load subscription data',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handlePayPalReturn = async (subscriptionId: string) => {
    try {
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions/activate-subscription`,
        { subscriptionId },
        { headers: { Authorization: `Bearer ${token}` } }
      )

      toast({
        title: 'Subscription Activated!',
        description: 'Your subscription has been successfully activated.',
      })

      fetchData()
    } catch (error) {
      toast({
        title: 'Activation Error',
        description: 'There was an error activating your subscription.',
        variant: 'destructive'
      })
    }
  }

  const handleSubscribe = async (plan: SubscriptionPlan) => {
    if (!selectedStudent) {
      toast({
        title: 'Error',
        description: 'Please select a student',
        variant: 'destructive'
      })
      return
    }

    try {
      setIsCreatingSubscription(true)
      const token = localStorage.getItem('token')
      
      const response = await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions/create-subscription`,
        {
          planId: plan.id,
          studentId: parseInt(selectedStudent),
          startDate: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().split('T')[0] // Start tomorrow
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )

      if (response.data.approvalUrl) {
        // Redirect to PayPal for subscription approval
        window.location.href = response.data.approvalUrl
      } else {
        throw new Error('No approval URL received')
      }
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to create subscription',
        variant: 'destructive'
      })
    } finally {
      setIsCreatingSubscription(false)
    }
  }

  const handleCancelSubscription = async (subscription: Subscription) => {
    if (!confirm('Are you sure you want to cancel this subscription?')) {
      return
    }

    try {
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions/cancel-subscription`,
        {
          subscriptionId: subscription.paypal_subscription_id,
          reason: 'User requested cancellation'
        },
        { headers: { Authorization: `Bearer ${token}` } }
      )

      toast({
        title: 'Subscription Cancelled',
        description: 'Your subscription has been cancelled successfully.',
      })

      fetchData()
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to cancel subscription',
        variant: 'destructive'
      })
    }
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'success' | 'warning' | 'destructive' | 'secondary'> = {
      active: 'success',
      pending: 'warning',
      cancelled: 'destructive',
      suspended: 'secondary'
    }
    return (
      <Badge variant={variants[status] || 'warning'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    )
  }

  const activeSubscriptions = subscriptions.filter(s => s.status === 'active')
  const totalMonthlyPayment = activeSubscriptions.reduce((sum, sub) => {
    const multiplier = sub.frequency === 'week' ? 4 : 1
    return sum + (sub.price_per_lesson * multiplier)
  }, 0)

  if (isLoading) {
    return <PageLoading />
  }

  return (
    <div className="page">
      <PageHeader
        title="Subscriptions"
        subtitle="Recurring plans paid through PayPal."
        actions={<Button onClick={() => router.push('/parent/teachers')}>Find a teacher</Button>}
      />

      <dl className="mb-10 grid grid-cols-3 divide-x rounded-2xl border bg-card shadow-card">
        {[
          { label: 'Active', value: String(activeSubscriptions.length) },
          { label: 'Per month', value: formatPlan(totalMonthlyPayment) },
          { label: 'All time', value: String(subscriptions.length) },
        ].map(stat => (
          <div key={stat.label} className="px-5 py-5">
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-1 font-display text-2xl font-medium">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {subscriptions.length === 0 ? (
        <EmptyState
          title="No subscriptions yet"
          body="For a regular slot, most families now use Repeat weekly when booking a lesson."
          action={<Button onClick={() => router.push('/parent/teachers')}>Find a teacher</Button>}
        />
      ) : (
        <ul className="divide-y rounded-2xl border bg-card shadow-card">
          {subscriptions.map((subscription) => (
            <li key={subscription.id} className="flex flex-col gap-4 px-5 py-5 sm:flex-row sm:items-start sm:px-6">
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-sans text-base font-semibold tracking-normal">{subscription.plan_name}</h3>
                  {getStatusBadge(subscription.status)}
                </div>
                {subscription.plan_description && (
                  <p className="mt-1 text-sm text-muted-foreground">{subscription.plan_description}</p>
                )}
                <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-2 text-sm md:grid-cols-4">
                  <div><dt className="text-muted-foreground">Child</dt><dd className="font-medium">{subscription.student_first_name} {subscription.student_last_name}</dd></div>
                  <div><dt className="text-muted-foreground">Teacher</dt><dd className="font-medium">{subscription.teacher_first_name} {subscription.teacher_last_name}</dd></div>
                  <div><dt className="text-muted-foreground">Price</dt><dd className="num font-medium">{formatPlan(subscription.price_per_lesson)} / {subscription.frequency}</dd></div>
                  <div><dt className="text-muted-foreground">Started</dt><dd className="num font-medium">{new Date(subscription.start_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</dd></div>
                </dl>
              </div>
              {subscription.status === 'active' && (
                <Button
                  variant="ghost"
                  size="sm"
                  className="self-start text-muted-foreground hover:bg-destructive-soft hover:text-destructive"
                  onClick={() => handleCancelSubscription(subscription)}
                >
                  Cancel
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Subscribe Dialog */}
      <Dialog open={showSubscribeDialog} onOpenChange={setShowSubscribeDialog}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Subscribe to plan</DialogTitle>
            <DialogDescription>
              Set up a recurring subscription for regular classes
            </DialogDescription>
          </DialogHeader>
          {selectedPlan && (
            <div className="space-y-4">
              <div className="rounded-xl bg-secondary p-4">
                <h3 className="font-semibold">{selectedPlan.name}</h3>
                <p className="text-sm text-muted-foreground mb-2">{selectedPlan.description}</p>
                <p className="num font-medium">{formatPlan(selectedPlan.price_per_lesson)} per {selectedPlan.frequency}</p>
                <p className="text-sm text-muted-foreground">
                  Teacher: {selectedPlan.teacher_first_name} {selectedPlan.teacher_last_name}
                </p>
              </div>
              
              <div className="space-y-2">
                <label className="text-sm font-medium">Child</label>
                <Select value={selectedStudent} onValueChange={setSelectedStudent}>
                  <SelectTrigger>
                    <SelectValue placeholder="Choose a student" />
                  </SelectTrigger>
                  <SelectContent>
                    {students.map((student) => (
                      <SelectItem key={student.id} value={student.id.toString()}>
                        {student.first_name} {student.last_name} ({student.arabic_recitation_level})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              
              <div className="rounded-xl bg-info-soft p-4">
                <div className="mb-1.5 flex items-center gap-2 text-info">
                  <CreditCard className="h-4 w-4" />
                  <p className="text-sm font-medium">Payment</p>
                </div>
                <p className="text-sm text-muted-foreground">
                  You will be redirected to PayPal to set up your recurring payment. 
                  Your first payment will be processed tomorrow.
                </p>
              </div>
              
              <div className="flex justify-end gap-2">
                <Button variant="outline" onClick={() => setShowSubscribeDialog(false)}>
                  Cancel
                </Button>
                <Button 
                  onClick={() => handleSubscribe(selectedPlan)}
                  disabled={isCreatingSubscription || !selectedStudent}
                >
                  {isCreatingSubscription ? 'Setting up...' : 'Subscribe with PayPal'}
                </Button>
              </div>
            </div>
          )}
        </DialogContent>
      </Dialog>
    </div>
  )
}