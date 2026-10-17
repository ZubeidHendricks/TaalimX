'use client'

import { useEffect, useState } from 'react'
import { useRouter, useParams } from 'next/navigation'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { useAuth } from '@/contexts/AuthContext'
import { ArrowLeft, Check, CheckCircle, ExternalLink, GraduationCap, XCircle } from 'lucide-react'
import { StatusBadge } from '@/components/admin/shared'
import { cn } from '@/lib/utils'
import axios from 'axios'
import { openProtectedFile } from '@/lib/api'
import { format } from 'date-fns'

interface Teacher {
  id: number
  first_name: string
  last_name: string
  email: string
  phone_number: string
  id_number: string
  address: string
  drivers_license_number: string
  drivers_license_expiry: string
  police_clearance_number: string
  police_clearance_expiry: string
  cv_url: string
  id_document_url?: string | null
  police_clearance_url?: string | null
  status: string
  created_at: string
}

interface Qualification {
  id: number
  institution: string
  qualification: string
  year_completed: number
}

export default function TeacherReviewPage() {
  const router = useRouter()
  const params = useParams()
  const { toast } = useToast()
  const { checkRole } = useAuth()
  const [teacher, setTeacher] = useState<Teacher | null>(null)
  const [qualifications, setQualifications] = useState<Qualification[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [rejectionReason, setRejectionReason] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    fetchTeacherDetails()
  }, [params.id])

  const fetchTeacherDetails = async () => {
    try {
      const token = localStorage.getItem('token')
      const config = { headers: { Authorization: `Bearer ${token}` } }

      // Fetch teacher details
      const teacherResponse = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/admin/teachers/${params.id}`,
        config
      )
      setTeacher(teacherResponse.data.teacher)
      setQualifications(teacherResponse.data.qualifications)
      setIsLoading(false)
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to fetch teacher details',
        variant: 'destructive'
      })
      setIsLoading(false)
    }
  }

  const handleApprove = async () => {
    try {
      setIsSubmitting(true)
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/admin/teachers/${params.id}/approve`,
        {},
        { headers: { Authorization: `Bearer ${token}` } }
      )

      toast({
        title: 'Success',
        description: 'Teacher approved successfully',
      })

      router.push('/admin/dashboard')
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to approve teacher',
        variant: 'destructive'
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleReject = async () => {
    if (!rejectionReason.trim()) {
      toast({
        title: 'Error',
        description: 'Please provide a reason for rejection',
        variant: 'destructive'
      })
      return
    }

    try {
      setIsSubmitting(true)
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/admin/teachers/${params.id}/reject`,
        { reason: rejectionReason },
        { headers: { Authorization: `Bearer ${token}` } }
      )

      toast({
        title: 'Success',
        description: 'Teacher application rejected',
      })

      router.push('/admin/dashboard')
    } catch (error) {
      toast({
        title: 'Error',
        description: 'Failed to reject teacher application',
        variant: 'destructive'
      })
    } finally {
      setIsSubmitting(false)
    }
  }

  const fmtDate = (value?: string | null) => (value ? format(new Date(value), 'd MMM yyyy') : null)

  if (isLoading) {
    return (
      <div className="page space-y-4" aria-busy="true">
        <div className="skeleton h-5 w-40 rounded-full" />
        <div className="skeleton h-10 w-72 rounded-lg" />
        <div className="grid gap-6 pt-4 lg:grid-cols-3">
          <div className="skeleton h-80 rounded-xl lg:col-span-2" />
          <div className="skeleton h-64 rounded-xl" />
        </div>
      </div>
    )
  }

  if (!teacher) {
    return (
      <div className="page">
        <p className="text-muted-foreground">Teacher not found</p>
      </div>
    )
  }

  const openDoc = (label: string, url: string) =>
    openProtectedFile(url).catch(() =>
      toast({ title: 'Error', description: `Could not open ${label}`, variant: 'destructive' })
    )

  const documents: Array<{ label: string; provided: boolean; meta?: React.ReactNode; url?: string | null }> = [
    { label: 'ID document', provided: Boolean(teacher.id_document_url), meta: teacher.id_number ? `ID number ${teacher.id_number}` : undefined, url: teacher.id_document_url },
    {
      label: 'Police clearance',
      provided: Boolean(teacher.police_clearance_number || teacher.police_clearance_url),
      meta: [teacher.police_clearance_number && `No. ${teacher.police_clearance_number}`, fmtDate(teacher.police_clearance_expiry) && `expires ${fmtDate(teacher.police_clearance_expiry)}`].filter(Boolean).join(' · ') || undefined,
      url: teacher.police_clearance_url
    },
    {
      label: "Driver's licence",
      provided: Boolean(teacher.drivers_license_number),
      meta: [teacher.drivers_license_number && `No. ${teacher.drivers_license_number}`, fmtDate(teacher.drivers_license_expiry) && `expires ${fmtDate(teacher.drivers_license_expiry)}`].filter(Boolean).join(' · ') || undefined
    },
    { label: 'CV', provided: Boolean(teacher.cv_url), url: teacher.cv_url }
  ]
  const providedCount = documents.filter(d => d.provided).length

  const sectionTitle = 'font-sans text-[15px] font-semibold tracking-normal'

  return (
    <div className="page">
      <button
        onClick={() => router.push('/admin/dashboard')}
        className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to dashboard
      </button>

      <div className="mt-6 flex flex-col gap-4 border-b pb-8 sm:flex-row sm:items-end sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-gold-soft font-display text-xl font-medium text-[hsl(30_60%_28%)]">
            {(teacher.first_name?.[0] || '') + (teacher.last_name?.[0] || '')}
          </div>
          <div>
            <p className="eyebrow">Teacher application</p>
            <h1 className="page-title mt-1">{teacher.first_name} {teacher.last_name}</h1>
          </div>
        </div>
        <div className="flex items-center gap-3 text-sm text-muted-foreground">
          <StatusBadge status={teacher.status} />
          <span>Applied {fmtDate(teacher.created_at)}</span>
        </div>
      </div>

      <div className="mt-8 grid grid-cols-1 gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card>
            <CardHeader className="border-b px-6 py-4">
              <CardTitle className={sectionTitle}>Personal details</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              <dl className="grid divide-y overflow-hidden sm:grid-cols-2 sm:divide-y-0">
                {[
                  { label: 'Email', value: teacher.email },
                  { label: 'Phone', value: teacher.phone_number },
                  { label: 'ID number', value: teacher.id_number },
                  { label: 'Address', value: teacher.address || 'Not provided' }
                ].map((row, i) => (
                  <div key={row.label} className={cn('min-w-0 px-6 py-4', i < 2 && 'sm:border-b', i % 2 === 0 && 'sm:border-r')}>
                    <dt className="text-xs font-medium text-muted-foreground">{row.label}</dt>
                    <dd className="mt-1 break-words text-[15px]">{row.value || '—'}</dd>
                  </div>
                ))}
              </dl>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="flex flex-row items-center justify-between space-y-0 border-b px-6 py-4">
              <CardTitle className={sectionTitle}>Documents</CardTitle>
              <span className="num text-sm text-muted-foreground">{providedCount} of {documents.length} provided</span>
            </CardHeader>
            <CardContent className="p-0">
              <ul className="divide-y">
                {documents.map(doc => (
                  <li key={doc.label} className="flex items-center gap-4 px-6 py-4">
                    <span
                      className={cn(
                        'flex h-8 w-8 shrink-0 items-center justify-center rounded-full',
                        doc.provided ? 'bg-success-soft text-success' : 'border border-dashed border-input text-muted-foreground'
                      )}
                    >
                      {doc.provided ? <Check className="h-4 w-4" strokeWidth={3} /> : <span className="h-1.5 w-1.5 rounded-full bg-current" />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-[15px] font-medium">{doc.label}</p>
                      <p className="truncate text-[13px] text-muted-foreground">{doc.provided ? doc.meta || 'Provided' : 'Not provided'}</p>
                    </div>
                    {doc.url && (
                      <Button variant="outline" size="sm" onClick={() => openDoc(doc.label, doc.url as string)}>
                        View <ExternalLink className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </li>
                ))}
              </ul>
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b px-6 py-4">
              <CardTitle className={sectionTitle}>Qualifications</CardTitle>
            </CardHeader>
            <CardContent className="p-0">
              {qualifications.length > 0 ? (
                <ul className="divide-y">
                  {qualifications.map((qualification) => (
                    <li key={qualification.id} className="flex items-start gap-4 px-6 py-4">
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary">
                        <GraduationCap className="h-4 w-4" />
                      </span>
                      <div className="min-w-0 flex-1">
                        <p className="text-[15px] font-medium">{qualification.qualification}</p>
                        <p className="text-[13px] text-muted-foreground">{qualification.institution}</p>
                      </div>
                      <span className="num text-sm text-muted-foreground">{qualification.year_completed}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="px-6 py-8 text-sm text-muted-foreground">No qualifications added</p>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="space-y-6 lg:sticky lg:top-24 lg:self-start">
          <Card>
            <CardHeader className="border-b px-6 py-4">
              <CardTitle className={sectionTitle}>Decision</CardTitle>
            </CardHeader>
            <CardContent className="pt-5">
              {teacher.status === 'pending' ? (
                <div className="space-y-4">
                  <Button className="w-full" size="lg" onClick={handleApprove} disabled={isSubmitting}>
                    <CheckCircle className="h-4 w-4" />
                    Approve teacher
                  </Button>
                  <div className="relative py-1 text-center text-xs text-muted-foreground">
                    <span className="relative z-10 bg-card px-2">or reject with a reason</span>
                    <span className="absolute inset-x-0 top-1/2 border-t" />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="rejection-reason" className="sr-only">Rejection reason</Label>
                    <Textarea
                      id="rejection-reason"
                      placeholder="Tell the applicant why, they will see this"
                      value={rejectionReason}
                      onChange={(e) => setRejectionReason(e.target.value)}
                      rows={3}
                    />
                  </div>
                  <Button
                    variant="outline"
                    className="w-full border-destructive/30 text-destructive hover:border-destructive/60 hover:bg-destructive-soft hover:text-destructive"
                    onClick={handleReject}
                    disabled={isSubmitting}
                  >
                    <XCircle className="h-4 w-4" />
                    Reject application
                  </Button>
                </div>
              ) : (
                <p className="text-sm text-muted-foreground">
                  This application is <span className="font-medium text-foreground">{teacher.status}</span>. Manage it from the Teachers tab.
                </p>
              )}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="border-b px-6 py-4">
              <CardTitle className={sectionTitle}>Interview notes</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-5">
              <Textarea placeholder="Add interview notes here…" rows={5} />
              <Button variant="outline" className="w-full">
                Save notes
              </Button>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  )
}
