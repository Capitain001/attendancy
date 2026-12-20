// src/components/personal/teacher/screen/PersonalCourseDetailScreen.tsx
// Écran : fiche du cours + sheet d'édition. La page (serveur) fournit les données et les
// server actions ; l'écran ne garde que l'état d'ouverture de la sheet.
'use client'

import { useState } from 'react'

import { PersonalCourseDetail } from '@/components/personal/teacher/section/PersonalCourseDetail'
import {
    PersonalCourseEditSheet,
    type CourseFormValues,
    type UpdateCourseResult,
} from '@/components/personal/teacher/section/PersonalCourseEditSheet'
import { ERRORS } from '@/config'
import { toast } from '@/lib/toast/custom-toast'
import type { GetCourseDetailDto } from '@/services/course'

interface PersonalCourseDetailScreenProps {
    course: NonNullable<GetCourseDetailDto>
    coursesHref: string
    // Server actions de la page : elles connaissent le cours (params) et l'org (token).
    onUpdate: (values: CourseFormValues) => Promise<UpdateCourseResult>
    onRemove: () => Promise<void>
}

export function PersonalCourseDetailScreen({
    course,
    coursesHref,
    onUpdate,
    onRemove,
}: PersonalCourseDetailScreenProps) {

    const [isEditOpen, setIsEditOpen] = useState(false)

    const handleSaved = () => {
        setIsEditOpen(false)
        toast.success(ERRORS.UI.FEEDBACK.course.status.update, 'feedback-status')

    }

    return (
        <>
            <PersonalCourseDetail
                course={course}
                coursesHref={coursesHref}
                onEdit={() => setIsEditOpen(true)}
                onRemove={onRemove}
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