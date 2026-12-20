// src/components/personal/teacher/screen/PersonalCourseDetailScreen.tsx
// Écran : fiche du cours + sheet d'édition. La page (serveur) fournit les données et les
// server actions ; l'écran ne garde que l'état d'ouverture de la sheet.
'use client'

import { useState } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'

import { DeletePCourseModal } from '@/components/personal/teacher/courses/DeletePCourseModal'
import { PersonalCourseDetail } from '@/components/personal/teacher/section/PersonalCourseDetail'
import {
    PersonalCourseEditSheet,
    type UpdateCourseResult,
} from '@/components/personal/teacher/section/PersonalCourseEditSheet'
import { ERRORS } from '@/config'
import { toast } from '@/lib/toast/custom-toast'
import type { GetCourseDetailDto } from '@/services/course'

interface PersonalCourseDetailScreenProps {
    course: NonNullable<GetCourseDetailDto>
    coursesHref: string
    // Server actions de la page : elles connaissent le cours (params) et l'org (token).
    onUpdate: (formData: FormData) => Promise<UpdateCourseResult>
    onRemove: () => Promise<void>
}

export function PersonalCourseDetailScreen({
    course,
    coursesHref,
    onUpdate,
    onRemove,
}: PersonalCourseDetailScreenProps) {
    const router = useRouter()
    const [isEditOpen, setIsEditOpen] = useState(false)

    const handleSaved = () => {
        setIsEditOpen(false)
        toast.success(ERRORS.UI.FEEDBACK.course.status.update, 'feedback-status')
        router.refresh()
    }

    return (
        <>
            <PersonalCourseDetail
                course={course}
                classLink={
                    <Link
                        href={coursesHref}
                        className="font-medium text-foreground underline-offset-4 transition-colors hover:underline"
                    >
                        {course.class.name}
                    </Link>
                }
                action={
                    <button
                        type="button"
                        onClick={() => setIsEditOpen(true)}
                        className="inline-flex h-9 shrink-0 cursor-pointer items-center rounded-sm border border-foreground/15 px-3 text-sm font-medium text-foreground transition-colors hover:bg-foreground/5"
                    >
                        Modifier
                    </button>
                }
                removeAction={<DeletePCourseModal courseName={course.name} action={onRemove} />}
            />

            <PersonalCourseEditSheet
                course={course}
                open={isEditOpen}
                onOpenChange={setIsEditOpen}
                onSubmit={onUpdate}
                onSaved={handleSaved}
            />
        </>
    )
}

export default PersonalCourseDetailScreen