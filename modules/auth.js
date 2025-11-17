import { page } from './chrome.js'

export let login = null
export let password = null
export let step = 'login' // login → password → done
export let savedLogin = null // НОВОЕ: для хранения логина для restartBot
export let savedPassword = null // НОВОЕ: для хранения пароля для restartBot
let authResolve // НОВОЕ: внутренний резолв для промиса
export let authPromise = null // НОВОЕ: промис для ожидания авторизации

export async function startAuthFlow(bot, chatId) {
	step = 'login'

	// создаём промис, который разрешится после авторизации
	authPromise = new Promise(resolve => {
		authResolve = resolve
	})

	await bot.sendMessage(chatId, 'Введите логин:')

	// ждём, пока пользователь введёт логин и пароль
	await authPromise
}

// Обработка сообщений для логина/пароля
export async function handleAuthMessage(bot, msg) {
	const text = msg.text
	const chatId = msg.chat.id

	if (!text || text.startsWith('/')) return // пропускаем команды и пустые сообщения

	if (step === 'login') {
		login = text
		savedLogin = text // НОВОЕ
		step = 'password'
		await bot.sendMessage(chatId, 'Введите пароль:')
	} else if (step === 'password') {
		password = text
		savedPassword = text // НОВОЕ
		step = 'done'
		await bot.sendMessage(chatId, 'Логин и пароль получены! Авторизация...')

		// НОВОЕ: вызываем авторизацию
		await authorize(bot, chatId)

		// НОВОЕ: разрешаем промис, чтобы startAuthFlow продолжила выполнение
		if (authResolve) authResolve()
	}
}

async function authorize(bot, chatId) {
	try {
		if (!page) throw new Error('Страница не открыта')

		await page.waitForSelector('input[name="username"]', { timeout: 15000 })
		await page.waitForSelector('input[name="password"]', { timeout: 15000 })
		await page.waitForSelector('button.ladda-button.main-form__submit', {
			timeout: 15000,
		})

		await page.type('input[name="username"]', login, { delay: 100 })
		await page.type('input[name="password"]', password, { delay: 100 })
		await page.click('button.ladda-button.main-form__submit')

		await new Promise(resolve => setTimeout(resolve, 4000))

		const success = page.url().includes('/reports')

		if (success) {
			await bot.sendMessage(chatId, '✅ Авторизация прошла успешно!')
		} else {
			await bot.sendMessage(
				chatId,
				'❌ Не удалось авторизоваться. Проверьте логин/пароль.'
			)
		}
	} catch (err) {
		console.log(err)
		await bot.sendMessage(chatId, 'Ошибка при авторизации!')
	}
}

// НОВОЕ: подписка на все сообщения для логина/пароля
export function listenAuthMessages(bot) {
	bot.on('message', async msg => {
		await handleAuthMessage(bot, msg)
	})
}

export function resetAuth() {
	login = null
	password = null
	step = 'login'
	authResolve = null
	authPromise = null
}
