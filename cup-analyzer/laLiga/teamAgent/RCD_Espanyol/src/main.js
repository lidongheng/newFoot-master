import { mountTeamApp } from '@laLiga/team-app-shared/bootstrap';
import App from './App.vue';

mountTeamApp(App).catch((error) => {
  console.error(error);
});
