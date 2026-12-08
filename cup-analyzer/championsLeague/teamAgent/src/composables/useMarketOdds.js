import { useChampionsLeagueData } from './useChampionsLeagueData';
import { useReportTable } from './useReportTable';

export function useMarketOdds() {
  const data = useChampionsLeagueData();
  const { report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useReportTable('championOdds');
  return { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell };
}
