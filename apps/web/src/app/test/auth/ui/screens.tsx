// src/app/test/auth/ui/screens.tsx
// Écrans du flux auth rendus seuls. `locked` : l'envoi partirait vraiment par email,
// l'écran est donc affiché sans interaction.
import { LoginForm } from '@/components/auth/login/LoginForm'
import ForgotPassword from '@/components/auth/password/ForgotPassword'
import { UpdatePasswordForm } from '@/components/auth/password/UpdatePasswordForm'
import { SignupPrincipalForm } from '@/components/auth/signup/SignupPrincipalForm'
import { SignupPersonalForm } from '@/components/auth/signup/SignupPersonalForm'
import ProfileStepper from '@/components/auth/signup/flow/profile/ProfileStepper'
import { OrgSetupForm } from '@/components/auth/org/OrgSetupForm'
import { LinkExpired } from '@/components/auth/ui/LinkExpired'

// Action factice : le formulaire personnel reçoit la sienne en prop
async function ignorePersonalSignupAction() {
  'use server'
  return null
}

export const SCREENS: Record<string, { title: string; locked?: boolean; render: () => React.ReactNode }> = {
  login: { title: 'Connexion', render: () => <LoginForm /> },
  'login-erreur': {
    title: 'Connexion (erreur)',
    render: () => <LoginForm notice="La connexion a échoué." />,
  },
  'inscription-direction': {
    title: 'Inscription direction',
    locked: true,
    render: () => <SignupPrincipalForm />,
  },
  'inscription-personnelle': {
    title: 'Inscription personnelle',
    render: () => <SignupPersonalForm action={ignorePersonalSignupAction} />,
  },
  'mot-de-passe-oublie': { title: 'Mot de passe oublié', locked: true, render: () => <ForgotPassword /> },
  'reinitialisation-expiree': {
    title: 'Réinitialisation expirée',
    locked: true,
    render: () => <ForgotPassword notice="Ce lien a expiré. Demandez-en un nouveau." />,
  },
  'nouveau-mot-de-passe': { title: 'Nouveau mot de passe', render: () => <UpdatePasswordForm /> },
  'lien-expire': { title: 'Lien expiré', locked: true, render: () => <LinkExpired /> },
  profil: { title: 'Profil', render: () => <ProfileStepper /> },
  etablissement: { title: 'Établissement', render: () => <OrgSetupForm /> },
}
