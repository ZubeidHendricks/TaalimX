'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { useToast } from '@/components/ui/use-toast'
import { Plus, ArrowRight } from 'lucide-react'
import axios from 'axios'
import OutstandingBanner from '@/components/OutstandingBanner'
import UpcomingClassesCard from '@/components/UpcomingClassesCard'
import { useAuth } from '@/contexts/AuthContext'
import { Avatar, PageHeader, PageLoading } from '../_ui'

interface Student {
  id: number
  first_name: string
  last_name: string
  date_of_birth: string
  school_name: string
  grade: string
  arabic_recitation_level: 'beginner' | 'intermediate' | 'advanced' | 'expert'
}

interface Class {
  id: number
  teacher_name: string
  subject: string
  start_time: string
  end_time: string
  status: 'scheduled' | 'confirmed' | 'completed' | 'cancelled'
  price_per_lesson: number
}

export default function ParentDashboard() {
  const router = useRouter()
  const { toast } = useToast()
  const { user } = useAuth()
  const [students, setStudents] = useState<Student[]>([])
  const [isLoading, setIsLoading] = useState(true)
  const [isAddStudentOpen, setIsAddStudentOpen] = useState(false)

  const [newStudent, setNewStudent] = useState({
    firstName: '',
    lastName: '',
    dateOfBirth: '',
    schoolName: '',
    grade: '',
    arabicRecitationLevel: 'beginner'
  })

  useEffect(() => {
    // New parents finish onboarding (profile + children) before using the dashboard
    const checkOnboarding = async () => {
      const token = localStorage.getItem('token')
      if (!token) {
        router.push('/sign-in')
        return
      }
      try {
        const response = await axios.get(
          `${process.env.NEXT_PUBLIC_API_URL}/api/parents/onboarding`,
          { headers: { Authorization: `Bearer ${token}` } }
        )
        if (!response.data.completed) {
          router.replace('/parent/onboarding')
          return
        }
      } catch (error) {
        // Fall through to the dashboard if the status check fails
      }
      fetchStudents()
    }
    checkOnboarding()
  }, [])

  const fetchStudents = async () => {
    try {
      const token = localStorage.getItem('token')
      if (!token) {
        router.push('/sign-in')
        return
      }

      const response = await axios.get(
        `${process.env.NEXT_PUBLIC_API_URL}/api/students`,
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )
      setStudents(response.data)
      setIsLoading(false)
    } catch (error: any) {
      console.error('Dashboard error:', error)
      if (error.response?.status === 401) {
        router.push('/sign-in')
      } else {
        toast({
          title: 'Error',
          description: 'Failed to load students',
          variant: 'destructive'
        })
      }
      setIsLoading(false)
    }
  }

  const handleAddStudent = async () => {
    try {
      const token = localStorage.getItem('token')
      
      await axios.post(
        `${process.env.NEXT_PUBLIC_API_URL}/api/students`,
        {
          firstName: newStudent.firstName,
          lastName: newStudent.lastName,
          dateOfBirth: newStudent.dateOfBirth,
          schoolName: newStudent.schoolName,
          grade: newStudent.grade,
          arabicRecitationLevel: newStudent.arabicRecitationLevel
        },
        {
          headers: { Authorization: `Bearer ${token}` }
        }
      )

      toast({
        title: 'Success',
        description: 'Student added successfully',
      })

      setIsAddStudentOpen(false)
      setNewStudent({
        firstName: '',
        lastName: '',
        dateOfBirth: '',
        schoolName: '',
        grade: '',
        arabicRecitationLevel: 'beginner'
      })
      fetchStudents()
    } catch (error: any) {
      toast({
        title: 'Error',
        description: error.response?.data?.error || 'Failed to add student',
        variant: 'destructive'
      })
    }
  }

  const LEVELS: Record<string, string> = {
    beginner: 'Beginner',
    intermediate: 'Intermediate',
    advanced: 'Advanced',
    expert: 'Fluent',
  }

  const ageOf = (dob: string) => {
    if (!dob) return null
    const d = new Date(dob)
    const now = new Date()
    let age = now.getFullYear() - d.getFullYear()
    if (now < new Date(now.getFullYear(), d.getMonth(), d.getDate())) age--
    return age
  }

  if (isLoading) {
    return <PageLoading />
  }

  const firstName = user?.firstName

  return (
    <div className="page">
      <PageHeader
        title={firstName ? <>Salaam, {firstName}</> : 'Your family'}
        subtitle="Lessons coming up and your children, in one place."
        actions={
          <>
              <Dialog open={isAddStudentOpen} onOpenChange={setIsAddStudentOpen}>
                <DialogTrigger asChild>
                  <Button variant="outline">
                    <Plus /> Add a child
                  </Button>
                </DialogTrigger>
                <DialogContent className="sm:max-w-[425px]">
                  <DialogHeader>
                    <DialogTitle>Add a child</DialogTitle>
                    <DialogDescription>
                      Teachers use this to plan the first lesson. You can change it later.
                    </DialogDescription>
                  </DialogHeader>
                  <div className="grid gap-4 py-2">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="firstName">First name</Label>
                        <Input
                          id="firstName"
                          value={newStudent.firstName}
                          onChange={(e) => setNewStudent({ ...newStudent, firstName: e.target.value })}
                        />
                      </div>
                      <div className="space-y-2">
                        <Label htmlFor="lastName">Last name</Label>
                        <Input
                          id="lastName"
                          value={newStudent.lastName}
                          onChange={(e) => setNewStudent({ ...newStudent, lastName: e.target.value })}
                        />
                      </div>
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="dateOfBirth">Date of birth</Label>
                      <Input
                        id="dateOfBirth"
                        type="date"
                        value={newStudent.dateOfBirth}
                        onChange={(e) => setNewStudent({ ...newStudent, dateOfBirth: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="schoolName">School (optional)</Label>
                      <Input
                        id="schoolName"
                        value={newStudent.schoolName}
                        onChange={(e) => setNewStudent({ ...newStudent, schoolName: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="grade">Grade (optional)</Label>
                      <Input
                        id="grade"
                        value={newStudent.grade}
                        onChange={(e) => setNewStudent({ ...newStudent, grade: e.target.value })}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="level">Qur'an reading level</Label>
                      <Select 
                        value={newStudent.arabicRecitationLevel}
                        onValueChange={(value) => setNewStudent({ ...newStudent, arabicRecitationLevel: value })}
                      >
                        <SelectTrigger>
                          <SelectValue placeholder="Select level" />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="beginner">Beginner</SelectItem>
                          <SelectItem value="intermediate">Intermediate</SelectItem>
                          <SelectItem value="advanced">Advanced</SelectItem>
                          <SelectItem value="expert">Expert</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
                  </div>
                  <Button onClick={handleAddStudent} size="lg" className="w-full">Save child</Button>
                </DialogContent>
              </Dialog>
            <Button asChild>
              <Link href="/parent/teachers">Book a lesson</Link>
            </Button>
          </>
        }
      />

      <div className="mb-8 empty:hidden">
        <OutstandingBanner />
      </div>

      <div className="grid gap-10 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-12">
        <UpcomingClassesCard />

        <section>
          <div className="mb-4 flex items-end justify-between">
            <h2 className="text-xl font-medium">Children</h2>
            {students.length > 0 && (
              <button
                onClick={() => setIsAddStudentOpen(true)}
                className="inline-flex items-center gap-1 text-sm font-medium text-primary hover:underline"
              >
                <Plus className="h-4 w-4" /> Add
              </button>
            )}
          </div>

          {students.length === 0 ? (
            <div className="rounded-2xl border border-dashed bg-card/60 px-6 py-10 text-center">
              <p className="font-medium">No children added yet</p>
              <p className="mx-auto mt-1.5 max-w-xs text-sm text-muted-foreground">
                Add a child so teachers know who they&apos;re teaching.
              </p>
              <Button className="mt-5" variant="outline" onClick={() => setIsAddStudentOpen(true)}>
                <Plus /> Add a child
              </Button>
            </div>
          ) : (
            <ul className="divide-y rounded-2xl border bg-card shadow-card">
              {students.map((student) => {
                const age = ageOf(student.date_of_birth)
                return (
                  <li key={student.id} className="flex items-center gap-4 px-5 py-4">
                    <Avatar name={`${student.first_name} ${student.last_name}`} tone="green" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{student.first_name} {student.last_name}</p>
                      <p className="truncate text-sm text-muted-foreground">
                        {[age !== null && age >= 0 ? `${age} years` : null, LEVELS[student.arabic_recitation_level] || student.arabic_recitation_level]
                          .filter(Boolean).join(' · ')}
                      </p>
                    </div>
                    <Button asChild size="sm" variant="ghost" className="shrink-0 text-primary hover:text-primary">
                      <Link href={`/parent/book-class?student=${student.id}`} aria-label={`Book a lesson for ${student.first_name}`}>
                        Book <ArrowRight />
                      </Link>
                    </Button>
                  </li>
                )
              })}
            </ul>
          )}
        </section>
      </div>
    </div>
  )
}
