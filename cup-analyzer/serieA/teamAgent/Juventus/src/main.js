import { mountTeamApp } from '@serieA/team-app-shared/bootstrap';
import App from './App.vue';

mountTeamApp(App).catch((error) => {
  console.error(error);
});
