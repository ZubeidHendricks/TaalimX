'use client'

import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { Plus, Calendar } from 'lucide-react'
import { SkeletonRows } from '@/components/motion/Skeleton'
import { formatMoney } from '@/lib/money'

// Legacy PayPal plans are created in rand by the API (routes/subscriptions.js)
const PLAN_CURRENCY = 'ZAR'
const formatPlan = (value: number | string | null | undefined) => formatMoney(value, PLAN_CURRENCY)
import axios from 'axios'

interface SubscriptionPlan {
  id: number
  name: string
  description: string
  price_per_lesson: number
  frequency: string
  status: string
  active_subscriptions: number
  paypal_plan_id: string
  created_at: string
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
  parent_first_name: string
  parent_last_name: string
  start_date: string
  activated_at?: string
  cancelled_at?: string
}

export default function TeacherSubscriptions() {
  const { toast } = useToast()
  const [plans, setPlans] = useState<SubscriptionPlan[]>([])
  const [subscriptions, setSubscriptions] = useState<Subscription[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isCreatingPlan, setIsCreatingPlan] = useState(false)
  const [showCreateDialog, setShowCreateDialog] = useState(false)
  
  const [newPlan, setNewPlan] = useState({
    name: '',
    description: '',
    pricePerLesson: '',
    frequency: 'week'
  })

  useEffect(() => {
    fetchData()
  }, [])

  const fetchData = async () => {
    try {
      setIsLoading(true)
      const token = localStorage.getItem('token')
      
      if (!token) {
        return
      }

      const config = {
        headers: { Authorization: `Bearer ${token}` }
      }

      const [plansResponse, subscriptionsResponse] = await Promise.all([
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions/plans`, config),
        axios.get(`${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions`, config)
      ])

      setPlans(plansResponse.data)
      setSubscriptions(subscriptionsResponse.data)
    } catch (error) {
      toast({
        title: 'Couldn’t load your plans',
        description: 'Check your connection and try again.',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const handleCreatePlan = async () => {
    if (!newPlan.name || !newPlan.description || !newPlan.pricePerLesson) {
      toast({
        title: 'A few details are missing',
        description: 'Add a name, description and price.',
        variant: 'destructive'
      })
      return
    }

    try {
      setIsCreatingPlan(true)
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/subscriptions/create-plan`,
        {
          name: newPlan.name,
          description: newPlan.description,
          pricePerLesson: parseFloat(newPlan.pricePerLesson),
          frequency: newPlan.frequency
        },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      toast({
        title: 'Plan created',
        description: 'Parents can now subscribe to it.',
      })

      setShowCreateDialog(false)
      setNewPlan({ name: '', description: '', pricePerLesson: '', frequency: 'week' })
      fetchData()
    } catch (error) {
      toast({
        title: 'Couldn’t create the plan',
        description: 'Please try again.',
        variant: 'destructive'
      })
    } finally {
      setIsCreatingPlan(false)
    }
  }

  const getStatusBadge = (status: string) => {
    const variants: Record<string, 'success' | 'warning' | 'secondary' | 'outline'> = {
      active: 'success',
      pending: 'warning',
      cancelled: 'secondary',
      suspended: 'outline'
    }
    return (
      <Badge variant={variants[status] || 'outline'}>
        {status.charAt(0).toUpperCase() + status.slice(1)}
      </Badge>
    )
  }

  const totalActiveSubscriptions = plans.reduce((sum, plan) => sum + plan.active_subscriptions, 0)
  const totalMonthlyRevenue = plans.reduce((sum, plan) => {
    const multiplier = plan.frequency === 'week' ? 4 : 1
    return sum + (plan.price_per_lesson * plan.active_subscriptions * multiplier)
  }, 0)

  if (isLoading) {
    return (
      <div className="page">
        <div className="skeleton mb-3 h-10 w-64 rounded-lg" />
        <div className="skeleton mb-8 h-5 w-80 max-w-full rounded-md" />
        <SkeletonRows rows={4} />
      </div>
    )
  }

  const stats = [
    { label: 'Active subscribers', value: String(totalActiveSubscriptions) },
    { label: 'Expected per month', value: formatPlan(totalMonthlyRevenue) },
    { label: 'Active plans', value: String(plans.filter(p => p.status === 'active').length) },
  ]

  return (
    <div className="page">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="page-title">Subscription plans</h1>
          <p className="page-subtitle">Recurring lesson packages parents can subscribe to.</p>
        </div>

        <Dialog open={showCreateDialog} onOpenChange={setShowCreateDialog}>
          <DialogTrigger asChild>
            <Button>
              <Plus /> New plan
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle className="font-display text-2xl font-medium">New subscription plan</DialogTitle>
              <DialogDescription>
                A recurring package parents can subscribe to.
              </DialogDescription>
            </DialogHeader>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <Label htmlFor="planName">Plan name</Label>
                <Input
                  id="planName"
                  placeholder="e.g. Weekly Qur'an lessons"
                  value={newPlan.name}
                  onChange={(e) => setNewPlan(prev => ({ ...prev, name: e.target.value }))}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="planDescription">Description</Label>
                <Textarea
                  id="planDescription"
                  placeholder="What's included, who it's for"
                  value={newPlan.description}
                  onChange={(e) => setNewPlan(prev => ({ ...prev, description: e.target.value }))}
                />
              </div>

              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <Label htmlFor="pricePerLesson">Price per lesson (rand)</Label>
                  <Input
                    id="pricePerLesson"
                    type="number"
                    min="0"
                    step="10"
                    placeholder="150"
                    className="num"
                    value={newPlan.pricePerLesson}
                    onChange={(e) => setNewPlan(prev => ({ ...prev, pricePerLesson: e.target.value }))}
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="frequency">Billed</Label>
                  <Select value={newPlan.frequency} onValueChange={(value) => setNewPlan(prev => ({ ...prev, frequency: value }))}>
                    <SelectTrigger id="frequency">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="week">Weekly</SelectItem>
                      <SelectItem value="month">Monthly</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <Button variant="ghost" onClick={() => setShowCreateDialog(false)}>
                  Cancel
                </Button>
                <Button onClick={handleCreatePlan} disabled={isCreatingPlan}>
                  {isCreatingPlan ? 'Creating…' : 'Create plan'}
                </Button>
              </div>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      <dl className="mt-8 grid overflow-hidden rounded-2xl border bg-card shadow-card sm:grid-cols-3 sm:divide-x">
        {stats.map((stat, i) => (
          <div key={stat.label} className={i > 0 ? 'border-t p-6 sm:border-t-0' : 'p-6'}>
            <dt className="text-sm text-muted-foreground">{stat.label}</dt>
            <dd className="num mt-2 font-display text-3xl font-medium tracking-display">{stat.value}</dd>
          </div>
        ))}
      </dl>

      {/* Plans */}
      <section className="mt-10">
        <h2 className="text-2xl font-medium">Your plans</h2>
        {plans.length === 0 ? (
          <div className="mt-4 rounded-2xl border border-dashed bg-card/50 px-6 py-14 text-center">
            <Calendar className="mx-auto h-6 w-6 text-muted-foreground" />
            <p className="mt-3 font-medium">No plans yet</p>
            <p className="mt-1 text-sm text-muted-foreground">Create a plan to offer a regular weekly or monthly package.</p>
            <Button variant="outline" size="sm" className="mt-5" onClick={() => setShowCreateDialog(true)}>
              <Plus /> New plan
            </Button>
          </div>
        ) : (
          <ul className="mt-4 divide-y overflow-hidden rounded-2xl border bg-card shadow-card">
            {plans.map((plan) => (
              <li key={plan.id} className="flex flex-col gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="font-sans text-base font-semibold tracking-normal">{plan.name}</h3>
                    {getStatusBadge(plan.status)}
                  </div>
                  <p className="mt-1 text-sm text-muted-foreground">{plan.description}</p>
                </div>
                <div className="num flex shrink-0 items-center gap-6 text-sm">
                  <div className="text-right">
                    <p className="font-medium">{formatPlan(plan.price_per_lesson)}</p>
                    <p className="text-xs text-muted-foreground">per {plan.frequency}</p>
                  </div>
                  <div className="text-right">
                    <p className="font-medium">{plan.active_subscriptions}</p>
                    <p className="text-xs text-muted-foreground">subscribers</p>
                  </div>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Subscribers */}
      <section className="mt-10">
        <h2 className="text-2xl font-medium">Subscribers</h2>
        {subscriptions.length === 0 ? (
          <p className="mt-4 rounded-2xl border border-dashed bg-card/50 px-6 py-12 text-center text-sm text-muted-foreground">
            No one has subscribed yet.
          </p>
        ) : (
          <div className="mt-4 overflow-x-auto rounded-2xl border bg-card shadow-card">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-5 py-3 font-medium">Plan</th>
                  <th className="px-5 py-3 font-medium">Student</th>
                  <th className="px-5 py-3 font-medium">Parent</th>
                  <th className="px-5 py-3 text-right font-medium">Price</th>
                  <th className="px-5 py-3 font-medium">Started</th>
                  <th className="px-5 py-3 font-medium">Status</th>
                </tr>
              </thead>
              <tbody className="num divide-y">
                {subscriptions.map((subscription) => (
                  <tr key={subscription.id} className="transition-colors hover:bg-secondary/50">
                    <td className="px-5 py-3.5 font-medium">{subscription.plan_name}</td>
                    <td className="px-5 py-3.5">{subscription.student_first_name} {subscription.student_last_name}</td>
                    <td className="px-5 py-3.5 text-muted-foreground">{subscription.parent_first_name} {subscription.parent_last_name}</td>
                    <td className="px-5 py-3.5 text-right">{formatPlan(subscription.price_per_lesson)} <span className="text-muted-foreground">/ {subscription.frequency}</span></td>
                    <td className="px-5 py-3.5 text-muted-foreground">{new Date(subscription.start_date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })}</td>
                    <td className="px-5 py-3.5">{getStatusBadge(subscription.status)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  )
}
