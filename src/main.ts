import dotenv from "dotenv";
dotenv.config();

import fs from "fs/promises";
import inquirer from "inquirer";
import { createTransport } from "nodemailer";
import path from "path";

const EMAILS_DIR = "emails";
const GROUPS_DIR = "groups";

const SMTP_HOST = process.env['SMTP_HOST'];
const SMTP_PORT = process.env['SMTP_PORT'];
const SMTP_SECURE = process.env['SMTP_SECURE'] === 'true';
const SMTP_USER = process.env['SMTP_USER'];
const SMTP_PASSWORD = process.env['SMTP_PASSWORD'];
const SMTP_FROM = process.env['SMTP_FROM'] || SMTP_USER;

type GroupEntry = {
    name: string;
    emails: string[];
};


// INIT SMTP
console.log('Initializing ...');
const transport = createTransport({
    host: SMTP_HOST,
    port: SMTP_PORT,
    secure: SMTP_SECURE,
    auth: {
        user: SMTP_USER,
        pass: SMTP_PASSWORD
    }
});
const transportValid = await transport.verify().catch((err) => err);
if(transportValid !== true){
    console.error('SMTP server is not reachable.');
    console.error(transportValid);
    // console.log('SMTP HOST:', SMTP_HOST);
    // console.log('SMTP PORT:', SMTP_PORT);
    // console.log('SMTP SECURE:', SMTP_SECURE);
    process.exit(1);
}


// INIT GROUPS
await fs.mkdir(GROUPS_DIR, { recursive: true });
const groupFiles = await fs.readdir(GROUPS_DIR);
if(groupFiles.length === 0){
    console.warn('No group files found.');
    console.log();
    console.log('Create at least one group file with one person per line in the following format:');
    console.log('<NAME> <OR FIRST NAME AND LAST NAME>; <EMAIL_1>; <EMAIL_2>; ...');
    console.log();
    console.log('Example Group.txt');
    console.log('Alice Wonderland; alice@gmail.com; info@alice.de');
    console.log('Bob; bob@gmail.com');
    console.log('Charlie; charlie@gmail.com');
    console.log();
    console.log('Try again after you have created at least one file.');
    process.exit(0);
}


// INIT EMAILS
await fs.mkdir(EMAILS_DIR, { recursive: true });
const emailFiles = await fs.readdir(EMAILS_DIR);
const validEmailNamesSet = new Set<string>();
for(let i=0; i < emailFiles.length; i++){
    const emailFile = emailFiles[i]!;
    const extIdx = emailFile.lastIndexOf('.');
    if(extIdx === -1) continue;
    
    const emailName = emailFile.substring(0, extIdx);
    const ext = emailFile.substring(extIdx + 1).toLowerCase();

    if(
        (ext === 'subject' && !emailFiles.includes(emailName+'.html') && !emailFiles.includes(emailName+'.txt')) ||
        ((ext === 'html' || ext === 'txt') && !emailFiles.includes(emailName+'.subject'))
    ){
        console.warn(`An email must always have a .subject file and at least one .html or .txt file. Email '${ emailName }' does not fullfill this requirement. Skipping.`);
        continue;
    }

    validEmailNamesSet.add(emailName);
}
const emails = Array.from(validEmailNamesSet).sort();
console.log();





// SELECT EMAIL
for(let i=0; i < emails.length; i++){
    console.log('[ '+(i+1)+'] - '+emails[i]!);
}
console.log('Enter the number of the email template to use:');

const selectedEmailNum = await inquirer.prompt([
    {
        type: 'number',
        name: 'emailNum',
        message: 'Email number:',
        validate: (value: string) => {
            const num = parseInt(value);
            if(isNaN(num)){
                return 'Please enter a number.';
            }
            if(num < 1 || num > groupFiles.length){
                return 'Please enter a number between 1 and '+emails.length;
            }
            return true;
        }
    }
]);
console.log();

const email = emails[selectedEmailNum.emailNum - 1]!;
const subjectTemplate = await fs.readFile(path.resolve(EMAILS_DIR, email+'.subject')).then(buf => buf.toString());
const bodyHtmlTemplate = await fs.readFile(path.resolve(EMAILS_DIR, email+'.html')).then(buf => buf.toString()).catch(() => null);
const bodyTextTemplate = await fs.readFile(path.resolve(EMAILS_DIR, email+'.txt')).then(buf => buf.toString()).catch(() => null);
if(!subjectTemplate){
    console.error(`Subject file not found: ${email}.subject`);
    process.exit(1);
}
if(!bodyHtmlTemplate && !bodyTextTemplate){
    console.error(`Body file not found: ${email}.html or ${email}.txt`);
    process.exit(1);
}


// SELECT GROUP
for(let i=0; i < groupFiles.length; i++){
    const groupFile = groupFiles[i]!;
    const extIdx = groupFile.lastIndexOf('.');
    const groupName = extIdx > 0 ? groupFile.substring(0, extIdx) : groupFile;
    console.log('[ '+(i+1)+' ] - '+groupName);
}
console.log('Enter the number of the group to use:');
const selectedFileNum = await inquirer.prompt([
    {
        type: 'number',
        name: 'groupFileNum',
        message: 'Group file number:',
        validate: (value: string) => {
            const num = parseInt(value);
            if(isNaN(num)){
                return 'Please enter a number.';
            }
            if(num < 1 || num > groupFiles.length){
                return 'Please enter a number between 1 and '+groupFiles.length;
            }
            return true;
        }
    }
]);
console.log();

const groupFile = groupFiles[selectedFileNum.groupFileNum - 1];
const groupFileContent = await fs.readFile(GROUPS_DIR+'/'+groupFile, 'utf-8');

// split lines
const groupLines = groupFileContent.split(/\r\n|\n|\r/);
const group: GroupEntry[] = [];
for(let lineIdx = 0; lineIdx < groupLines.length; lineIdx++){
    const line = groupLines[lineIdx]!;
    const [name, ...rawEmails] = line.split(/;|:/).map(e => e.trim()).filter(e => e !== '');
    const emails = rawEmails.flatMap(e => e.split(/\s|,/)).map(e => e.trim()).filter(e => e !== '');
    if(!name || name.length === 0 || name.startsWith('#')) continue;
    if(emails.length === 0){
        console.warn(`No email provided for ${name} in line ${lineIdx+1} of ${groupFile}. Skipping...`);
        continue;
    }
    group.push({
        name: name.trim(),
        emails: emails.map((email) => email.trim())
    });
}
if(group.length === 0){
    console.warn(`No entries found in ${groupFile}. Skipping...`);
    process.exit(0);
}
if(group.length === 1){
    console.log(`Found only ${group.length} entr${group.length === 1 ? 'y' : 'ies'} in ${groupFile}. Skipping...`);
    process.exit(0);
}

console.log(`Found ${group.length} entries in group file:`);
for(const entry of group){
    console.log(`- ${entry.name}: ${entry.emails.join(', ')}`);
}
console.log();




// ask for approval
console.log('Should they be shuffled and emails sent? (y/n)');
const answer = await inquirer.prompt({
    type: 'input',
    name: 'answer',
    message: 'Answer',
    default: 'y',
    validate: (input) => input === 'y' || input === 'n',
    transformer: (input) => input === 'y' ? true : false
});
if(!answer.answer){
    console.log('Aborting...');
    process.exit(0);
}
console.log();


console.log('Shuffling ...');
const shuffledGroup = [...group];
shuffledGroup.sort(() => Math.random() - 0.5);
console.log('Shuffeled');
console.log();



function replaceVariables(str: string, variables: {[key: string]: string | number}): string {
    const regex = /{{([^}]+)}}/g;
    return str.replace(regex, (match, variable) => {
        const value = variables[variable];
        if(value === undefined){
            throw new Error(`Variable ${variable} not found`);
        }
        return value.toString();
    });
}


console.log('Sending emails ...');
const year = (new Date()).getFullYear();
const semiFailedGivers: (GroupEntry & { failedEmails: string[] })[] = [];
const completelyFailedGivers: GroupEntry[] = [];
const sendingPromises = [];
for(let i=0; i < shuffledGroup.length; i++){
    const giver = shuffledGroup[i]!;
    const recipient = shuffledGroup[(i + 1) % shuffledGroup.length]!;

    const VARIABLES = {
        GIVER: giver.name,
        RECIPIENT: recipient.name,
        YEAR: year,
    };
    const subject = replaceVariables(subjectTemplate, VARIABLES);
    const bodyHtml = bodyHtmlTemplate ? replaceVariables(bodyHtmlTemplate, VARIABLES) : undefined;
    const bodyText = bodyTextTemplate ? replaceVariables(bodyTextTemplate, VARIABLES) : undefined;

    sendingPromises.push(
        transport.sendMail({
            from: SMTP_FROM,
            html: bodyHtml,
            subject: subject,
            text: bodyText,
            to: giver.emails.join(', '),
        })
        .then((result) => {
            if(result.rejected.length >= giver.emails.length){
                completelyFailedGivers.push(giver);
            } else if(result.rejected.length > 0){
                semiFailedGivers.push({
                    ...giver,
                    failedEmails: result.rejected,
                });
            }
        })
        .catch(() => {
            completelyFailedGivers.push(giver);
        })
    );
}
await Promise.allSettled(sendingPromises);
if(completelyFailedGivers.length > 0){
    console.log(`${completelyFailedGivers.length} receiver${completelyFailedGivers.length === 1 ? '' : 's'} completely failed to receive their email:`);
    completelyFailedGivers.forEach(giver => {
        console.log(`- ${giver.name}: ${giver.emails.join(', ')}`);
    });
}
if(semiFailedGivers.length > 0){
    console.log(`${semiFailedGivers.length} receiver${semiFailedGivers.length === 1 ? '' : 's'} got at least one email but not for all email addresses:`);
    semiFailedGivers.forEach(giver => {
        console.log(`- ${giver.name}: worked=(${giver.emails.join(', ')}) failed=(${giver.failedEmails.join(', ')})`);
    });
}
if(completelyFailedGivers.length === 0 && semiFailedGivers.length === 0){
    console.log(`All receivers received their email successfully.`);
}
console.log('Done');