import { apiClient } from '../../api/apiClient';
export async function fetchJobInsights() {
  const res = await apiClient.get('/admin/observability/jobs');
  return res.data;
}
