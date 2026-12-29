import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { tickItem } from '../lib/daily'

const KEY = ['daily']

/** Refetches on focus and hourly, so a tab left open overnight starts the new day. */
export const useDaily = () =>
  useQuery({ queryKey: KEY, queryFn: () => api.get('/daily'), refetchOnWindowFocus: true, refetchInterval: 60 * 60 * 1000 })

/** One write hook. `optimistic(old, vars)` shows the change straight away. */
function useDailyWrite(mutationFn, optimistic) {
  const client = useQueryClient()
  return useMutation({
    mutationKey: ['daily-write'],
    mutationFn,
    onMutate: async (vars) => {
      if (!optimistic) return undefined
      await client.cancelQueries({ queryKey: KEY })
      const before = client.getQueryData(KEY)
      if (before) client.setQueryData(KEY, optimistic(before, vars))
      return { before }
    },
    onError: (_err, _vars, ctx) => { if (ctx?.before) client.setQueryData(KEY, ctx.before) },
    onSettled: () => {
      // Several quick ticks: refresh once the last has saved, so none flickers back.
      if (client.isMutating({ mutationKey: ['daily-write'] }) > 1) return
      for (const key of ['daily', 'tasks', 'today']) client.invalidateQueries({ queryKey: [key] })
    },
  })
}

export const useTickDaily = () => useDailyWrite(({ id, done }) => api.patch(`/tasks/${id}`, { status: done ? 'done' : 'todo' }), tickItem)
export const useDailyRule = () => useDailyWrite(({ id, ...rule }) => api.patch(`/daily/${id}/rule`, rule))
export const useDailyLog = () => useDailyWrite((body) => api.post('/daily/log', body))
export const useDailyOrder = () => useDailyWrite(({ id, ids }) => api.post(`/daily/${id}/order`, { ids }))
export const useAddDailyItem = () => useDailyWrite((body) => api.post('/tasks', body))
export const useEditDailyTask = () => useDailyWrite(({ id, ...body }) => api.patch(`/tasks/${id}`, body))
export const useDeleteDailyTask = () => useDailyWrite((id) => api.del(`/tasks/${id}`))
