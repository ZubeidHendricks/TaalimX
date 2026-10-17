'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useToast } from '@/components/ui/use-toast'
import { Upload, CheckCircle, Plus, ArrowRight } from 'lucide-react'
import { cn } from '@/lib/utils'
import axios from 'axios'

interface StepProps {
  children: React.ReactNode
  isActive: boolean
}

const Step = ({ children, isActive }: StepProps) => {
  if (!isActive) return null
  return <div>{children}</div>
}

export default function TeacherOnboarding() {
  const router = useRouter()
  const { toast } = useToast()
  const [currentStep, setCurrentStep] = useState(1)
  const [isLoading, setIsLoading] = useState(false)
  
  const [formData, setFormData] = useState({
    idNumber: '',
    address: '',
    driversLicenseNumber: '',
    driversLicenseExpiry: '',
    policeClearanceNumber: '',
    policeClearanceExpiry: '',
    qualifications: [{ institution: '', qualification: '', yearCompleted: '' }]
  })

  const [files, setFiles] = useState({
    cv: null as File | null,
    policeClearance: null as File | null,
    id: null as File | null
  })

  const totalSteps = 4

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>, fileType: keyof typeof files) => {
    if (e.target.files && e.target.files[0]) {
      setFiles({ ...files, [fileType]: e.target.files[0] })
    }
  }

  const addQualification = () => {
    setFormData({
      ...formData,
      qualifications: [
        ...formData.qualifications,
        { institution: '', qualification: '', yearCompleted: '' }
      ]
    })
  }

  const updateQualification = (index: number, field: string, value: string) => {
    const updatedQualifications = [...formData.qualifications]
    updatedQualifications[index] = { ...updatedQualifications[index], [field]: value }
    setFormData({ ...formData, qualifications: updatedQualifications })
  }

  const handleNext = () => {
    if (currentStep < totalSteps) {
      setCurrentStep(currentStep + 1)
    }
  }

  const handleBack = () => {
    if (currentStep > 1) {
      setCurrentStep(currentStep - 1)
    }
  }

  const handleSubmit = async () => {
    setIsLoading(true)

    try {
      const token = localStorage.getItem('token')
      
      // First update teacher profile
      await axios.put(
        `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/profile`,
        {
          idNumber: formData.idNumber,
          address: formData.address,
          driversLicenseNumber: formData.driversLicenseNumber,
          driversLicenseExpiry: formData.driversLicenseExpiry || null,
          policeClearanceNumber: formData.policeClearanceNumber,
          policeClearanceExpiry: formData.policeClearanceExpiry
        },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      // Add qualifications
      for (const qualification of formData.qualifications) {
        if (qualification.institution && qualification.qualification && qualification.yearCompleted) {
          await axios.post(
            `${process.env.NEXT_PUBLIC_API_URL}/api/teachers/qualifications`,
            {
              institution: qualification.institution,
              qualification: qualification.qualification,
              yearCompleted: parseInt(qualification.yearCompleted)
            },
            {
              headers: { Authorization: `Bearer ${token}` }
            }
          )
        }
      }

      // Upload files
      if (files.cv) {
        const cvFormData = new FormData()
        cvFormData.append('file', files.cv)
        cvFormData.append('type', 'cv')
        
        await axios.post(
          `${process.env.NEXT_PUBLIC_API_URL}/api/uploads/teacher-documents`,
          cvFormData,
          {
            headers: { 
              Authorization: `Bearer ${token}`,
              'Content-Type': 'multipart/form-data'
            }
          }
        )
      }

      toast({
        title: 'Application sent',
        description: 'We’ll be in touch about your interview.',
      })

      router.push('/teacher/dashboard')
    } catch (error: any) {
      toast({
        title: 'Couldn’t send your application',
        description: error.response?.data?.error || 'Please check your details and try again.',
        variant: 'destructive'
      })
    } finally {
      setIsLoading(false)
    }
  }

  const steps = [
    { title: 'About you', description: 'Your identification details. Only our vetting team sees these.' },
    { title: 'Documents', description: 'We check these before your interview.' },
    { title: 'Qualifications', description: 'Where you studied: ijazah, degrees, certificates.' },
    { title: 'Review', description: 'Check everything, then send your application.' },
  ]
  const step = steps[currentStep - 1]

  return (
    <div className="page max-w-3xl">
      <p className="eyebrow">Teacher application</p>
      <h1 className="page-title mt-2">Tell us about your teaching</h1>
      <p className="page-subtitle">Four short steps. You can come back and finish later.</p>

      {/* Stepper */}
      <ol className="mt-8 grid grid-cols-4 gap-2" aria-label="Progress">
        {steps.map((s, i) => {
          const n = i + 1
          const state = n < currentStep ? 'done' : n === currentStep ? 'current' : 'todo'
          return (
            <li key={s.title} aria-current={state === 'current' ? 'step' : undefined}>
              <div className={cn('h-1 rounded-full transition-colors duration-300', state === 'todo' ? 'bg-secondary' : 'bg-primary')} />
              <p className={cn('mt-2 hidden text-xs font-medium sm:block', state === 'todo' ? 'text-muted-foreground' : 'text-foreground')}>
                <span className="num mr-1 text-muted-foreground">{n}.</span>{s.title}
              </p>
            </li>
          )
        })}
      </ol>
      <p className="num mt-2 text-xs text-muted-foreground sm:hidden">Step {currentStep} of {totalSteps} · {step.title}</p>

      <section className="mt-6 rounded-2xl border bg-card p-6 shadow-card md:p-8">
        <h2 className="text-2xl font-medium">{step.title}</h2>
        <p className="mt-1 text-[15px] text-muted-foreground">{step.description}</p>

        <div className="mt-8">
          {/* Step 1: Personal Information */}
          <Step isActive={currentStep === 1}>
            <div className="space-y-5">
              <div className="space-y-1.5">
                <Label htmlFor="idNumber">ID number</Label>
                <Input
                  id="idNumber"
                  value={formData.idNumber}
                  onChange={(e) => setFormData({ ...formData, idNumber: e.target.value })}
                  placeholder="As it appears on your ID or passport"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="address">Address</Label>
                <Input
                  id="address"
                  value={formData.address}
                  onChange={(e) => setFormData({ ...formData, address: e.target.value })}
                  placeholder="Street, suburb, city"
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="driversLicenseNumber">Driver&rsquo;s licence number <span className="font-normal text-muted-foreground">(optional)</span></Label>
                  <Input
                    id="driversLicenseNumber"
                    value={formData.driversLicenseNumber}
                    onChange={(e) => setFormData({ ...formData, driversLicenseNumber: e.target.value })}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="driversLicenseExpiry">Licence expiry</Label>
                  <Input
                    id="driversLicenseExpiry"
                    type="date"
                    value={formData.driversLicenseExpiry}
                    onChange={(e) => setFormData({ ...formData, driversLicenseExpiry: e.target.value })}
                  />
                </div>
              </div>
            </div>
          </Step>

          {/* Step 2: Documentation */}
          <Step isActive={currentStep === 2}>
            <div className="space-y-6">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="policeClearanceNumber">Police clearance number</Label>
                  <Input
                    id="policeClearanceNumber"
                    value={formData.policeClearanceNumber}
                    onChange={(e) => setFormData({ ...formData, policeClearanceNumber: e.target.value })}
                    required
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="policeClearanceExpiry">Police clearance expiry</Label>
                  <Input
                    id="policeClearanceExpiry"
                    type="date"
                    value={formData.policeClearanceExpiry}
                    onChange={(e) => setFormData({ ...formData, policeClearanceExpiry: e.target.value })}
                    required
                  />
                </div>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <Dropzone id="cv" label="CV" accept=".pdf,.doc,.docx" hint="PDF or Word, up to 10 MB"
                  file={files.cv} onChange={(e) => handleFileChange(e, 'cv')} />
                <Dropzone id="id" label="ID document" accept=".pdf,.jpg,.jpeg,.png" hint="PDF, JPG or PNG, up to 10 MB"
                  file={files.id} onChange={(e) => handleFileChange(e, 'id')} />
              </div>
            </div>
          </Step>

          {/* Step 3: Qualifications */}
          <Step isActive={currentStep === 3}>
            <div className="space-y-4">
              {formData.qualifications.map((qualification, index) => (
                <div key={index} className="space-y-4 rounded-xl border bg-background p-5">
                  <p className="text-sm font-semibold">Qualification {index + 1}</p>
                  <div className="space-y-1.5">
                    <Label>Institution</Label>
                    <Input
                      value={qualification.institution}
                      onChange={(e) => updateQualification(index, 'institution', e.target.value)}
                      placeholder="Darul Uloom, university or college"
                    />
                  </div>
                  <div className="grid gap-4 sm:grid-cols-[1fr_8rem]">
                    <div className="space-y-1.5">
                      <Label>Qualification</Label>
                      <Input
                        value={qualification.qualification}
                        onChange={(e) => updateQualification(index, 'qualification', e.target.value)}
                        placeholder="e.g. Ijazah in Hafs, BA Arabic"
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label>Year</Label>
                      <Input
                        type="number"
                        className="num"
                        value={qualification.yearCompleted}
                        onChange={(e) => updateQualification(index, 'yearCompleted', e.target.value)}
                        placeholder="YYYY"
                        min="1900"
                        max={new Date().getFullYear()}
                      />
                    </div>
                  </div>
                </div>
              ))}
              <Button type="button" variant="ghost" className="text-primary" onClick={addQualification}>
                <Plus /> Add another qualification
              </Button>
            </div>
          </Step>

          {/* Step 4: Review */}
          <Step isActive={currentStep === 4}>
            <dl className="divide-y rounded-xl border bg-background">
              {[
                { label: 'ID number', value: formData.idNumber || '—' },
                { label: 'Police clearance', value: formData.policeClearanceNumber || '—' },
                { label: 'Qualifications', value: `${formData.qualifications.filter(q => q.institution).length} added` },
                { label: 'Documents', value: `${Object.values(files).filter(f => f).length} uploaded` },
              ].map(row => (
                <div key={row.label} className="flex items-center justify-between gap-4 px-5 py-3.5 text-sm">
                  <dt className="text-muted-foreground">{row.label}</dt>
                  <dd className="num font-medium">{row.value}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-sm text-muted-foreground">
              After you submit, our team reviews your application and contacts you to arrange a short interview.
            </p>
          </Step>
        </div>

        {/* Navigation */}
        <div className="mt-10 flex items-center justify-between border-t pt-6">
          <Button variant="ghost" onClick={handleBack} disabled={currentStep === 1}>
            Back
          </Button>
          {currentStep < totalSteps ? (
            <Button onClick={handleNext}>
              Continue <ArrowRight />
            </Button>
          ) : (
            <Button onClick={handleSubmit} disabled={isLoading}>
              {isLoading ? 'Sending…' : 'Submit application'}
            </Button>
          )}
        </div>
      </section>
    </div>
  )
}

function Dropzone({ id, label, accept, hint, file, onChange }: {
  id: string; label: string; accept: string; hint: string; file: File | null
  onChange: (e: React.ChangeEvent<HTMLInputElement>) => void
}) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id}>{label}</Label>
      <label
        htmlFor={id}
        className={cn(
          'flex cursor-pointer flex-col items-center rounded-xl border border-dashed px-4 py-7 text-center transition-colors',
          file ? 'border-success/40 bg-success-soft' : 'bg-background hover:border-primary/40 hover:bg-primary-soft/50'
        )}
      >
        <input type="file" id={id} className="sr-only" accept={accept} onChange={onChange} />
        {file ? <CheckCircle className="h-6 w-6 text-success" /> : <Upload className="h-6 w-6 text-muted-foreground" />}
        <span className="mt-2 max-w-full truncate text-sm font-medium">{file ? file.name : `Upload ${label.toLowerCase()}`}</span>
        <span className="mt-0.5 text-xs text-muted-foreground">{file ? 'Click to replace' : hint}</span>
      </label>
    </div>
  )
}
