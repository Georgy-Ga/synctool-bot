import dotenv from 'dotenv'
import telegramBot from 'node-telegram-bot-api'

import { listenAuthMessages, resetAuth, startAuthFlow } from './modules/auth.js'
import { closeBrowser, page, pageSynctool } from './modules/chrome.js'
import { startCollector, stopCollector } from './modules/collector.js'
import { goToAccountsAndClick } from './modules/filters.js'
import { initProfiles } from './modules/initProfiles.js'
import { restartBot } from './modules/restartBot.js'
dotenv.config()
import { isRestarting } from './modules/restartBot.js'

const bot = new telegramBot(process.env.TELEGRAM_TOKEN, { polling: true })
const url = 'http://ds.synctool.team/login'
let restartInterval
listenAuthMessages(bot)
let chatIdForRestart

process.on('uncaughtException', async err => {
	console.error('❌ Неперехваченная ошибка:', err)
	if (!isRestarting) await restartBot(bot, chatIdForRestart, url)
})

process.on('unhandledRejection', async reason => {
	console.error('❌ Необработанный Promise:', reason)
	if (!isRestarting) await restartBot(bot, chatIdForRestart, url)
})

bot.onText(/\/start/, async msg => {
	chatIdForRestart = msg.chat.id
	const chatId = chatIdForRestart
	try {
		// 1️⃣ Открываем страницу
		await pageSynctool(url)
		await new Promise(resolve => setTimeout(resolve, 1000))
		if (!page) throw new Error('Страница не открылась')
		await bot.sendMessage(chatId, 'Страница успешно загрузилась')

		// 2️⃣ Авторизация
		await startAuthFlow(bot, chatId)

		// 3️⃣ Применение фильтров
		await goToAccountsAndClick(page)

		// 4️⃣ Инициализация JSON (сохраняем все анкеты без уведомлений)
		await initProfiles(page)

		// 5️⃣ Запуск основного цикла сравнения и отправки новых анкет
		await startCollector(chatId, bot, page)

		if (restartInterval) {
			clearInterval(restartInterval)
			restartInterval = null
		}
		restartInterval = setInterval(async () => {
			console.log('⏰ Авто-перезапуск бота...')
			if (!isRestarting) await restartBot(bot, chatId, url)
		}, 10800000)
	} catch (err) {
		if (restartInterval) {
			clearInterval(restartInterval)
			restartInterval = null
		}
		console.log(err)
		await bot.sendMessage(
			chatId,
			`❌ Ошибка: ${
				err.message || err
			}. Начинается перезапуск бота...(авторизация не требуется)`
		)
		if (!isRestarting) await restartBot(bot, chatId, url)
	}
})

bot.onText(/\/stop/, async msg => {
	const chatId = msg.chat.id
	try {
		// Останавливаем сбор анкет
		await stopCollector(chatId, bot)

		// Закрываем браузер
		await closeBrowser()

		// Сбрасываем авторизацию
		resetAuth()
		if (restartInterval) {
			clearInterval(restartInterval)
			restartInterval = null
		}
		await bot.sendMessage(
			chatId,
			'Бот остановлен, для запуска воспользуйтесь командой /start'
		)
	} catch (err) {
		console.log(err)
		await bot.sendMessage(chatId, '❌ Ошибка при закрытии браузера!')
	}
})
