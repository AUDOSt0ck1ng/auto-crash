import './styles/style.css'
import {runGame} from './game/raceController'
import {restoreSkins} from './garage/skinCard'
import {migratePaint} from './garage/paintEditor'
import {modelIds} from './game/modelIds'

await restoreSkins()
for(const model of modelIds)await migratePaint(model)
runGame()
