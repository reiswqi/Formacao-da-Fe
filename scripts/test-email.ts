// Envoie UN e-mail de test avec la configuration SMTP courante : npm run mail:test -- adresse@exemple.fr
// N’affiche jamais le mot de passe. À lancer par le propriétaire, vers sa propre adresse.
import { config, configProblems } from '../server/config.ts';
import { sendMail } from '../server/mail.ts';
import { isEmail } from '../server/auth.ts';

const to = process.argv[2] ?? '';
if (!isEmail(to)) { console.error('Usage : npm run mail:test -- votre-adresse@exemple.fr'); process.exit(2); }
if (config.mailTransport !== 'smtp') { console.error('MAIL_TRANSPORT n’est pas « smtp » : rien n’est envoyé.'); process.exit(2); }
const problems = configProblems().filter((p) => !p.startsWith('En production'));
if (problems.length) { problems.forEach((p) => console.error(`Configuration : ${p}`)); process.exit(1); }
console.log(`Envoi via ${config.smtp.host}:${config.smtp.port} (${config.smtp.security}), expéditeur ${config.mailFrom}…`);
try {
  await sendMail({ to, subject: 'Test d’envoi — Formation pour affermir la foi', text: 'Bonjour,\n\nCe message confirme que l’envoi des liens de connexion fonctionne.\n\nL’équipe de la formation' });
  console.log('Envoyé. Vérifiez la boîte de réception (et le dossier indésirables).');
} catch (e) {
  console.error(`Échec : ${(e as Error).message}`);
  process.exit(1);
}
