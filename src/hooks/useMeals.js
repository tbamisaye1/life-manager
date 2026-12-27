import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { api } from '../lib/api'
import { dayKey } from '../lib/meals'

const today = () => `today=${dayKey()}`

export const useMealDay = (date) =>
  useQuery({ queryKey: ['meals', 'day', date], queryFn: () => api.get(`/meals/day?date=${date}&${today()}`), placeholderData: keepPreviousData, refetchOnWindowFocus: true })
export const useMealWeek = (start) =>
  useQuery({ queryKey: ['meals', 'week', start], queryFn: () => api.get(`/meals/week?start=${start}&${today()}`), placeholderData: keepPreviousData })
export const useMealLibrary = () =>
  useQuery({ queryKey: ['meals', 'library'], queryFn: () => api.get(`/meals/library?${today()}`) })
export const useMealShopping = (week, from) =>
  useQuery({ queryKey: ['meals', 'shopping', week, from], queryFn: () => api.get(`/meals/shopping?week=${week}&from=${from}&${today()}`) })
export const useMealHistory = (to) =>
  useQuery({ queryKey: ['meals', 'history', to], queryFn: () => api.get(`/meals/history?to=${to}&${today()}`) })

/** One write hook: put the fresh day or library straight on screen, then refresh the rest. */
function useMealWrite(mutationFn, also = []) {
  const client = useQueryClient()
  return useMutation({
    mutationFn,
    onSuccess: (data) => {
      if (data?.slots) client.setQueryData(['meals', 'day', data.date], data)
      if (data?.library) client.setQueryData(['meals', 'library'], data.library)
      client.invalidateQueries({ queryKey: ['meals'] })
      also.forEach((k) => client.invalidateQueries({ queryKey: [k] }))
    },
  })
}

export const usePlanSlot = () => useMealWrite(({ date, slot, ...body }) => api.patch(`/meals/plan/${date}/${slot}`, body))
export const useResetSlot = () => useMealWrite(({ date, slot }) => api.del(`/meals/plan/${date}/${slot}`))
export const useLogMeal = () => useMealWrite((body) => api.post('/meals/log', body))
export const useEditLog = () => useMealWrite(({ id, ...body }) => api.patch(`/meals/log/${encodeURIComponent(id)}`, body))
export const useUndoLog = () => useMealWrite((id) => api.del(`/meals/log/${encodeURIComponent(id)}`))
export const useCopyMeal = () => useMealWrite((body) => api.post('/meals/copy-meal', body))
export const useCopyWeek = () => useMealWrite((body) => api.post('/meals/copy-week', body))
export const useSaveTemplate = () => useMealWrite((from) => api.post('/meals/template/from-week', { from }))
export const useSaveFood = () => useMealWrite(({ id, ...body }) => (id ? api.patch(`/meals/foods/${id}`, body) : api.post('/meals/foods', body)))
export const useSaveRecipe = () => useMealWrite(({ id, ...body }) => (id ? api.patch(`/meals/recipes/${id}`, body) : api.post('/meals/recipes', body)))
export const useSaveMealSettings = () => useMealWrite((body) => api.patch('/meals/settings', body))
export const useSaveCheckin = () => useMealWrite(({ date, ...body }) => api.patch(`/meals/checkins/${date}`, body))
export const useSyncShopping = () => useMealWrite((body) => api.post('/meals/shopping/sync', body), ['tasks', 'today'])
