// src/components/direction/academic/UEForm.tsx
'use client'
import { useRef } from 'react'
import { useUEs } from '@/hooks/data/ue/useUEs'
import { input } from '@attendancy/ui/styles/ui/input'
import { Button } from '@/components/ui/button'
import { Plus } from 'lucide-react'
import { FormDialog } from '@/components/ui/FormDialog'
import { DialogFooter } from '@/components/ui/dialog'
import { GetDepartmentsDto } from '@/services/department'
import { UE_TYPE_LABELS } from '@/services/ue/constants'
import type { UEType } from '@/generated/prisma/enums'



function CreateForm({ departments, close }: { departments: GetDepartmentsDto; close: () => void }) {
  const { create, isCreating } = useUEs()
  const ref = useRef<HTMLFormElement>(null)

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const fd = new FormData(e.currentTarget)
    const name         = fd.get('name') as string
    const code         = (fd.get('code') as string) || undefined
    const departmentId = (fd.get('departmentId') as string) || undefined

    const type         = fd.get('type') as UEType

    await create?.({ data: { name, code, departmentId, type } })
    ref.current?.reset()
    close()
  }

  return (
    <form ref={ref} onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-1.5">
        <label htmlFor="ue-name" className={input.label}>Intitulé de l&apos;UE *</label>
        <input
          id="ue-name"
          name="name"
          type="text"
          required
          autoFocus
          placeholder="Algorithmique avancée"
          className={input.base}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ue-code" className={input.label}>Code</label>
        <input
          id="ue-code"
          name="code"
          type="text"
          placeholder="INF301"
          className={input.base}
        />
      </div>

      <div className="flex flex-col gap-1.5">
        <label htmlFor="ue-type" className={input.label}>Type d&apos;UE</label>
        <select id="ue-type" name="type" defaultValue="FONDAMENTALE" className={input.base}>
          {Object.entries(UE_TYPE_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
      </div>

      {departments.length > 0 && (
        <div className="flex flex-col gap-1.5">
          <label htmlFor="ue-dept" className={input.label}>Département</label>
          <select id="ue-dept" name="departmentId" className={input.base}>
            <option value="">Sans département</option>
            {departments.map((d) => (
              <option key={d.id} value={d.id}>{d.name}</option>
            ))}
          </select>
        </div>
      )}

      <DialogFooter>
        <Button type="button" variant="outline" size="sm" onClick={close}>Annuler</Button>
        <Button type="submit" size="sm" disabled={isCreating}>
          {isCreating ? 'Création…' : 'Créer'}
        </Button>
      </DialogFooter>
    </form>
  )
}

export function UECreateButton({ departments }: { departments: GetDepartmentsDto }) {
  return (
    <FormDialog
      trigger={
        <Button size="sm" variant="outline">
          <Plus className="size-3.5" />
          UE
        </Button>
      }
      title="Nouvelle unité d'enseignement"
    >
      {(close) => <CreateForm departments={departments} close={close} />}
    </FormDialog>
  )
}
