'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { format, formatDistanceToNowStrict } from 'date-fns'
import { Activity, Search } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'
import { api, apiError } from '@/lib/api'
import { DataTable, EmptyState, FilterSelect, LoadingRow, Panel, StatusBadge } from './shared'
import { ActivityFeed } from './ActivityTab'

interface Child {
  id: number
  name: string
  grade: string | null
  level: string | null
  dateOfBirth: string | null
  upcoming: number
  completed: number
}

interface Person {
  user_id: number
  email: string
  role: 'parent' | 'teacher'
  name: string
  phone: string | null
  created_at: string
  last_login_at: string | null
  last_seen_at: string | null
  email_verified: boolean
  teacher_status: string | null
  children: Child[]
  completed_classes: number
  upcoming_classes: number
}

const PAGE_SIZE = 50

const ageOf = (dob: string | null) => {
  if (!dob) return null
  const d = new Date(dob)
  const now = new Date()
  let age = now.getFullYear() - d.getFullYear()
  if (now.getMonth() < d.getMonth() || (now.getMonth() === d.getMonth() && now.getDate() < d.getDate())) age--
  return age >= 0 && age < 120 ? age : null
}

function LastActive({ iso }: { iso: string | null }) {
  if (!iso) return <span className="text-muted-foreground">Not yet</span>
  const d = new Date(iso)
  const recent = Date.now() - d.getTime() < 15 * 60 * 1000
  return (
    <span className="inline-flex items-center gap-1.5" title={format(d, 'd MMM yyyy, HH:mm')}>
      {recent && <span className="h-1.5 w-1.5 rounded-full bg-success" aria-label="Active now" />}
      {recent ? 'Active now' : `${formatDistanceToNowStrict(d)} ago`}
    </span>
  )
}

export default function PeopleTab() {
  const { toast } = useToast()
  const [role, setRole] = useState('all')
  const [sort, setSort] = useState('last_seen')
  const [search, setSearch] = useState('')
  const [q, setQ] = useState('')
  const [page, setPage] = useState(1)
  const [data, setData] = useState<{ people: Person[]; total: number } | null>(null)
  const [selected, setSelected] = useState<Person | null>(null)
  const debounce = useRef<ReturnType<typeof setTimeout>>()

  const load = useCallback(() => {
    setData(null)
    const params = new URLSearchParams({ sort, page: String(page), limit: String(PAGE_SIZE) })
    if (role !== 'all') params.set('role', role)
    if (q.trim()) params.set('q', q.trim())
    api.get<{ people: Person[]; total: number }>(`/api/admin/people?${params}`)
      .then(setData)
      .catch(error => {
        toast({ title: 'Error', description: apiError(error, 'Failed to load people'), variant: 'destructive' })
        setData({ people: [], total: 0 })
      })
  }, [role, sort, q, page, toast])

  useEffect(() => { load() }, [load])

  const onSearch = (value: string) => {
    setSearch(value)
    clearTimeout(debounce.current)
    debounce.current = setTimeout(() => { setQ(value); setPage(1) }, 350)
  }

  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1

  return (
    <Panel>
      <div className="flex flex-wrap items-center gap-3 border-b px-5 py-3.5 sm:px-6">
        <FilterSelect label="Show" value={role} onChange={v => { setRole(v); setPage(1) }} options={[
          { value: 'all', label: 'Everyone' },
          { value: 'parent', label: 'Parents' },
          { value: 'teacher', label: 'Teachers' },
        ]} />
        <FilterSelect label="Sort" value={sort} onChange={v => { setSort(v); setPage(1) }} options={[
          { value: 'last_seen', label: 'Recently active' },
          { value: 'newest', label: 'Newest' },
          { value: 'name', label: 'Name' },
        ]} />
        <div className="relative min-w-[14rem] flex-1 sm:max-w-xs">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={search} onChange={e => onSearch(e.target.value)} placeholder="Name, email or child…" className="h-9 rounded-full pl-9 text-sm" aria-label="Search people" />
        </div>
        {data && <span className="num ml-auto text-sm text-muted-foreground">{data.total} {data.total === 1 ? 'person' : 'people'}</span>}
      </div>

      {!data ? <LoadingRow /> : data.people.length === 0 ? <EmptyState>No one matches.</EmptyState> : (
        <DataTable headers={['Person', 'Role', 'Children', { label: 'Classes', align: 'right' }, 'Joined', 'Last active', '']}>
          {data.people.map(p => (
            <tr key={p.user_id}>
              <td>
                <div className="font-medium text-foreground">{p.name}</div>
                <div className="text-xs text-muted-foreground">
                  {p.email}{!p.email_verified && <span className="ml-1.5 text-warning">· email not verified</span>}
                </div>
              </td>
              <td>
                {p.role === 'teacher' ? (
                  <div className="flex items-center gap-2">Teacher <StatusBadge status={p.teacher_status} /></div>
                ) : 'Parent'}
              </td>
              <td className="!whitespace-normal">
                {p.role !== 'parent' ? <span className="text-muted-foreground">—</span>
                  : p.children.length === 0 ? <span className="text-xs text-warning">No children added</span> : (
                  <div className="flex max-w-[18rem] flex-wrap gap-1.5">
                    {p.children.map(c => {
                      const age = ageOf(c.dateOfBirth)
                      return (
                        <span key={c.id} className="rounded-full bg-secondary px-2.5 py-0.5 text-xs"
                          title={[age != null ? `${age} years old` : null, c.grade ? `Grade ${c.grade}` : null, c.level, `${c.upcoming} upcoming, ${c.completed} completed`].filter(Boolean).join(' · ')}>
                          {c.name.split(' ')[0]}{age != null && <span className="text-muted-foreground">, {age}</span>}
                        </span>
                      )
                    })}
                  </div>
                )}
              </td>
              <td className="num text-right">
                <div>{p.upcoming_classes} upcoming</div>
                <div className="text-xs text-muted-foreground">{p.completed_classes} completed</div>
              </td>
              <td className="text-muted-foreground">{format(new Date(p.created_at), 'd MMM yyyy')}</td>
              <td><LastActive iso={p.last_seen_at} /></td>
              <td>
                <Button size="sm" variant="outline" onClick={() => setSelected(p)}>
                  <Activity className="h-4 w-4" /> Activity
                </Button>
              </td>
            </tr>
          ))}
        </DataTable>
      )}

      {data && pages > 1 && (
        <div className="flex items-center justify-between border-t px-5 py-3 text-sm sm:px-6">
          <span className="text-muted-foreground">Page {page} of {pages}</span>
          <div className="flex gap-2">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>Previous</Button>
            <Button size="sm" variant="outline" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>Next</Button>
          </div>
        </div>
      )}

      <Dialog open={!!selected} onOpenChange={open => !open && setSelected(null)}>
        <DialogContent className="max-w-2xl gap-0 p-0">
          <DialogHeader className="border-b px-6 py-5">
            <DialogTitle>{selected?.name}</DialogTitle>
            <DialogDescription>
              {selected && [
                selected.role === 'teacher' ? 'Teacher' : 'Parent',
                selected.email,
                selected.phone,
                `joined ${format(new Date(selected.created_at), 'd MMM yyyy')}`,
                selected.last_login_at ? `last signed in ${formatDistanceToNowStrict(new Date(selected.last_login_at))} ago` : null,
              ].filter(Boolean).join(' · ')}
            </DialogDescription>
          </DialogHeader>
          {selected?.role === 'parent' && selected.children.length > 0 && (
            <div className="grid gap-2 border-b px-6 py-4 sm:grid-cols-2">
              {selected.children.map(c => {
                const age = ageOf(c.dateOfBirth)
                return (
                  <div key={c.id} className="rounded-xl border bg-secondary/30 px-4 py-3 text-sm">
                    <div className="font-medium">{c.name}</div>
                    <div className="text-xs text-muted-foreground">
                      {[age != null ? `${age} years` : null, c.grade ? `Grade ${c.grade}` : null, c.level].filter(Boolean).join(' · ') || 'No details yet'}
                    </div>
                    <div className="num mt-1 text-xs">{c.upcoming} upcoming · {c.completed} completed</div>
                  </div>
                )
              })}
            </div>
          )}
          <div className="max-h-[60vh] overflow-y-auto">
            {selected && <ActivityFeed userId={selected.user_id} />}
          </div>
        </DialogContent>
      </Dialog>
    </Panel>
  )
}
