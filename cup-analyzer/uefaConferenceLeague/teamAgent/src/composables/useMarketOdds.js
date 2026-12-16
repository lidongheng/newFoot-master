import { useUefaConferenceLeagueData } from './useUefaConferenceLeagueData';
import { useReportTable } from './useReportTable';

export function useMarketOdds() {
  const data = useUefaConferenceLeagueData();
  const { report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useReportTable('championOdds');
  return { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell };
}
