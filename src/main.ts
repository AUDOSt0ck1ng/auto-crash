import './styles/style.css'
import {runGame} from './game/raceController'
import {restoreSkins} from './garage/skinCard'
import {restoreAnimals} from './garage/animalCard'
import {openGame} from './room/session'
import {migratePaint} from './garage/paintEditor'
import {modelIds} from './game/modelIds'

await Promise.all([restoreSkins(),restoreAnimals()])
for(const model of modelIds)await migratePaint(model)
runGame(openGame)
