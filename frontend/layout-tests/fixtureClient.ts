import type { SupabaseClient } from '@supabase/supabase-js'
import { smokeClient } from '../src/test/smokeClient'

const accounts = [
  { user_id: 'student-a', email: 'alex@rpi.edu', account_group: 'user', eligible: true },
  {
    user_id: 'student-b',
    email: 'a-student-with-a-long-account-name@rpi.edu',
    account_group: 'user',
    eligible: true,
  },
  { user_id: 'smoke-student', email: 'admin@rpi.edu', account_group: 'admin', eligible: true },
]
let standingAttempts = 0

function result(data: unknown, error: { message: string } | null = null) {
  const promise = Promise.resolve({ data, error })
  const request = { abortSignal: () => request, then: promise.then.bind(promise) }
  return request
}

export const supabase = {
  ...smokeClient,
  rpc(name: string, args: Record<string, unknown>) {
    if (name === 'list_user_reports')
      return new URLSearchParams(window.location.search).get('reports') === 'error'
        ? result(null, {
            message:
              'Could not find the function public.list_user_reports(page_offset) in the schema cache',
          })
        : result([])
    if (name === 'list_account_groups') return result(accounts)
    if (name === 'get_account_standing') {
      standingAttempts++
      if (
        new URLSearchParams(window.location.search).get('standing') === 'error' &&
        standingAttempts === 1
      )
        return result(null, { message: 'Synthetic standing failure' })
      return result([{ strikes: 0, banned: false }])
    }
    return smokeClient.rpc(name, args)
  },
} as unknown as SupabaseClient
