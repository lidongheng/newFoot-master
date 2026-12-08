import { useChampionsLeagueData } from './useChampionsLeagueData';
import { useReportTable } from './useReportTable';

export function useTeamPower() {
  const data = useChampionsLeagueData();
  const { report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useReportTable('teamPower');
  return { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell };
}
