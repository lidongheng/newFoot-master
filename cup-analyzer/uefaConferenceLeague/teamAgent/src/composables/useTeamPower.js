import { useUefaConferenceLeagueData } from './useUefaConferenceLeagueData';
import { useReportTable } from './useReportTable';

export function useTeamPower() {
  const data = useUefaConferenceLeagueData();
  const { report, query, rows, visibleRows, sortBy, ariaSort, formatCell } = useReportTable('teamPower');
  return { data, report, query, rows, visibleRows, sortBy, ariaSort, formatCell };
}
